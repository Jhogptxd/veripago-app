import "server-only";
import type { BankNotification, CashierTerminal, Prisma, VerificationResult } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { decToNumber, toDecimal } from "@/lib/money";
import { formatUSD, BANK_LABEL, relativeMinutes } from "@/lib/format";
import { normalizeRef } from "@/lib/parsers/utils";
import { publish, type ScanSource } from "@/lib/realtime/bus";
import { serializePayment, type PaymentDTO } from "@/lib/payments/serialize";
import type { ReceiptExtraction } from "@/lib/ai/receipt-ocr";
import { NAME_MATCH_THRESHOLD, nameSimilarity } from "./name-similarity";

/**
 * Paso 2 del motor (Blueprint §8): Motor de cruce entre Foto Escaneada y Correo Bancario.
 *
 *  1. Búsqueda por referencia exacta (total o últimos 5 dígitos) + monto exacto.
 *       CLAIMED   → ALREADY_CLAIMED (alerta roja)
 *       AVAILABLE → se reclama atómicamente → VERIFIED (alerta verde)
 *  2. Fallback: AVAILABLE + monto exacto + recibido en los últimos 20 min + similitud de nombre.
 *  3. Nada → NOT_FOUND_IN_BANK (alerta roja; amarilla si es SPI pendiente).
 */

export const FALLBACK_WINDOW_MIN = 20;
const REPLAY_WINDOW_MIN = 120;

export type MatchStrategy = "REFERENCE" | "AMOUNT_TIME_NAME" | "IMAGE_HASH";

export type ReconcileOutcome = {
  scanId: string;
  result: VerificationResult;
  severity: "success" | "warning" | "danger";
  title: string;
  message: string;
  matchStrategy: MatchStrategy | null;
  payment: PaymentDTO | null;
  tamperingSuspected: boolean;
  tamperingReasons: string[];
  extractedAmount: number | null;
  extraction: ReceiptExtraction | null;
};

type Severity = ReconcileOutcome["severity"];

export type NotificationWithTerminal = BankNotification & { claimedByTerminal: Pick<CashierTerminal, "name"> | null };

export type ScanCtx = Ctx;
type Ctx = {
  orgId: string;
  terminalId: string;
  terminalName: string;
  extraction: ReceiptExtraction;
  imageSha256?: string | null;
  imageDataUri?: string | null;
  aiModel?: string | null;
  source?: ScanSource;
};

function scanData(
  ctx: Ctx,
  result: VerificationResult,
  severity: Severity,
  title: string,
  message: string,
  matchStrategy: MatchStrategy | null,
  matchedNotificationId: string | null,
): Prisma.ReceiptScanUncheckedCreateInput {
  const e = ctx.extraction;
  return {
    organizationId: ctx.orgId,
    terminalId: ctx.terminalId,
    terminalName: ctx.terminalName,
    severity,
    title,
    source: ctx.source ?? "CAMERA",
    imageSha256: ctx.imageSha256 ?? null,
    imageDataUri: ctx.imageDataUri ?? null,
    isBankReceipt: e.is_bank_receipt,
    bankDetected: e.bank_detected,
    extractedAmount: e.amount != null ? toDecimal(e.amount) : null,
    extractedReference: e.reference_number,
    extractedSenderName: e.sender_name,
    extractedDateTime: e.date_time_string,
    transferType: e.transfer_type,
    tamperingSuspected: e.visual_tampering_suspected,
    result,
    matchStrategy,
    message,
    matchedNotificationId,
    aiModel: ctx.aiModel ?? null,
    rawExtraction: e as unknown as Prisma.InputJsonValue,
  };
}

export async function finish(
  ctx: Ctx,
  result: VerificationResult,
  severity: ReconcileOutcome["severity"],
  title: string,
  message: string,
  matchStrategy: MatchStrategy | null,
  notification: NotificationWithTerminal | null,
  existingScanId?: string,
): Promise<ReconcileOutcome> {
  const scanId =
    existingScanId ??
    (await prisma.receiptScan.create({
      data: scanData(ctx, result, severity, title, message, matchStrategy, notification?.id ?? null),
      select: { id: true },
    })).id;
  await publish(ctx.orgId, {
    type: "scan.completed",
    id: scanId,
    result,
    terminalId: ctx.terminalId,
    source: ctx.source ?? "CAMERA",
  });
  return {
    scanId,
    result,
    severity,
    title,
    message,
    matchStrategy,
    payment: notification ? serializePayment(notification) : null,
    tamperingSuspected: ctx.extraction.visual_tampering_suspected,
    tamperingReasons: ctx.extraction.tampering_reasons,
    extractedAmount: ctx.extraction.amount,
    extraction: ctx.extraction,
  };
}

export function alreadyClaimedMessage(n: NotificationWithTerminal) {
  if (n.status === "FLAGGED") {
    return "Este pago fue bloqueado por el dueño como sospechoso. No entregues el producto.";
  }
  const who = n.claimedByName ?? n.claimedByTerminal?.name ?? "otra caja";
  const when = n.claimedAt ? relativeMinutes(n.claimedAt) : "antes";
  return `¡Cuidado! Este comprobante ya fue usado ${when} por ${who}. Posible reutilización de captura.`;
}

/** Reclama un pago AVAILABLE y registra el escaneo VERIFIED en una sola transacción. */
async function claimAndVerify(
  ctx: Ctx,
  n: NotificationWithTerminal,
  strategy: MatchStrategy,
): Promise<ReconcileOutcome> {
  const amount = decToNumber(n.amount);
  const tamperNote = ctx.extraction.visual_tampering_suspected
    ? " (La imagen mostró señales de edición, pero el banco confirma el pago.)"
    : "";
  const message = `${formatUSD(amount)} de ${n.senderName ?? "cliente"} · ${BANK_LABEL[n.bankSource]} · Comp. ${n.referenceNumber}.${tamperNote}`;

  const scanId = await prisma.$transaction(async (tx) => {
    const upd = await tx.bankNotification.updateMany({
      where: { id: n.id, organizationId: ctx.orgId, status: "AVAILABLE" },
      data: { status: "CLAIMED", claimedAt: new Date(), claimedByTerminalId: ctx.terminalId, claimedByName: ctx.terminalName },
    });
    if (upd.count === 0) return null; // otra caja lo reclamó un instante antes
    const scan = await tx.receiptScan.create({
      data: scanData(ctx, "VERIFIED", "success", "PAGO VERIFICADO", message, strategy, n.id),
      select: { id: true },
    });
    return scan.id;
  });

  const fresh = await prisma.bankNotification.findUniqueOrThrow({
    where: { id: n.id },
    include: { claimedByTerminal: { select: { name: true } } },
  });

  if (!scanId) {
    return finish(ctx, "ALREADY_CLAIMED", "danger", "¡COMPROBANTE YA USADO!", alreadyClaimedMessage(fresh), strategy, fresh);
  }
  await publish(ctx.orgId, { type: "payment.claimed", id: n.id });
  return finish(ctx, "VERIFIED", "success", "PAGO VERIFICADO", message, strategy, fresh, scanId);
}

export async function reconcileReceipt(ctx: Ctx): Promise<ReconcileOutcome> {
  const e = ctx.extraction;

  if (!e.is_bank_receipt) {
    return finish(ctx, "NOT_FOUND_IN_BANK", "danger", "NO ES UN COMPROBANTE",
      "La imagen no parece un comprobante de pago. Pide al cliente la pantalla de confirmación de su app bancaria.", null, null);
  }
  if (e.amount == null || e.amount <= 0) {
    return finish(ctx, "NOT_FOUND_IN_BANK", "danger", "MONTO ILEGIBLE",
      "No se pudo leer el monto del comprobante. Toma la foto de nuevo o verifica en el monitor de pagos.", null, null);
  }

  const amount = toDecimal(e.amount);
  const ref = normalizeRef(e.reference_number);

  // ── 1. Búsqueda por referencia (total o últimos 5 dígitos) ──
  if (ref.length >= 4) {
    const last5 = ref.slice(-5);
    const candidates = await prisma.bankNotification.findMany({
      where: {
        organizationId: ctx.orgId,
        OR: [{ referenceNumber: ref }, { referenceNumber: { endsWith: last5 } }],
      },
      include: { claimedByTerminal: { select: { name: true } } },
      orderBy: { receivedAt: "desc" },
      take: 25,
    });
    const refMatches = candidates.filter((c) => {
      const r = normalizeRef(c.referenceNumber);
      return r === ref || (ref.length >= 5 && r.endsWith(last5)) || (r.length >= 5 && ref.endsWith(r.slice(-5)));
    });
    const sameAmount = refMatches.filter((c) => c.amount.equals(amount));

    if (sameAmount.length > 0) {
      const available = sameAmount.find((c) => c.status === "AVAILABLE");
      if (available) return claimAndVerify(ctx, available, "REFERENCE");
      const used = sameAmount[0];
      return finish(ctx, "ALREADY_CLAIMED", "danger", "¡COMPROBANTE YA USADO!", alreadyClaimedMessage(used), "REFERENCE", used);
    }

    // Referencia EXACTA existe pero con otro monto → captura editada.
    // No se bloquea el pago real (la IA podría haber leído mal una cifra): se alerta al cajero
    // y queda registrado como intento de fraude en el dashboard del dueño.
    const exact = refMatches.find((c) => normalizeRef(c.referenceNumber) === ref);
    if (exact) {
      return finish(ctx, "AMOUNT_MISMATCH", "danger", "¡MONTO ALTERADO!",
        `El comprobante ${exact.referenceNumber} existe, pero el banco registró ${formatUSD(decToNumber(exact.amount))}, no ${formatUSD(e.amount)}. Posible captura editada: cobra el monto real o no entregues el producto.`,
        "REFERENCE", exact);
    }
  }

  // ── 2. Fallback: monto exacto + ventana de 20 min + similitud de nombre ──
  const since = new Date(Date.now() - FALLBACK_WINDOW_MIN * 60_000);
  const windowCandidates = await prisma.bankNotification.findMany({
    where: { organizationId: ctx.orgId, amount, receivedAt: { gte: since }, status: "AVAILABLE" },
    include: { claimedByTerminal: { select: { name: true } } },
    orderBy: { receivedAt: "asc" }, // FIFO: el pago más antiguo primero
  });

  if (e.sender_name) {
    const best = windowCandidates
      .map((c) => ({ c, score: nameSimilarity(e.sender_name, c.senderName) }))
      .filter((x) => x.score >= NAME_MATCH_THRESHOLD)
      .sort((a, b) => b.score - a.score)[0];
    if (best) return claimAndVerify(ctx, best.c, "AMOUNT_TIME_NAME");

    // Replay sin referencia legible: mismo monto + mismo nombre ya reclamado recientemente
    const replay = await prisma.bankNotification.findMany({
      where: {
        organizationId: ctx.orgId,
        amount,
        status: { in: ["CLAIMED", "FLAGGED"] },
        receivedAt: { gte: new Date(Date.now() - REPLAY_WINDOW_MIN * 60_000) },
      },
      include: { claimedByTerminal: { select: { name: true } } },
      orderBy: { claimedAt: "desc" },
    });
    const replayHit = replay.find((c) => nameSimilarity(e.sender_name, c.senderName) >= NAME_MATCH_THRESHOLD);
    // (ningún pago disponible coincide en nombre, pero uno ya usado sí → reutilización)
    if (replayHit) {
      return finish(ctx, "ALREADY_CLAIMED", "danger", "¡COMPROBANTE YA USADO!", alreadyClaimedMessage(replayHit), "AMOUNT_TIME_NAME", replayHit);
    }
  }

  // ── 3. No encontrado ──
  if (e.transfer_type === "INTERBANK_SPI_PENDING") {
    return finish(ctx, "NOT_FOUND_IN_BANK", "warning", "DINERO AÚN NO ACREDITADO",
      "Transferencia interbancaria (SPI) en proceso: puede tardar horas o hasta el siguiente día hábil. No entregues el producto hasta que llegue la notificación del banco.",
      null, null);
  }
  const hint =
    windowCandidates.length > 0
      ? ` Hay ${windowCandidates.length} pago(s) de ${formatUSD(e.amount)} sin confirmar en los últimos ${FALLBACK_WINDOW_MIN} min: revisa el monitor y reclámalo manualmente si corresponde.`
      : "";
  return finish(ctx, "NOT_FOUND_IN_BANK", windowCandidates.length > 0 ? "warning" : "danger", "PAGO NO ENCONTRADO",
    `El dinero NO ha entrado a la cuenta del negocio. Posible captura falsa o transferencia diferida.${hint}`, null, null);
}

/**
 * Atajo anti-replay: si la MISMA imagen (hash SHA-256) ya validó un pago en esta
 * organización, se bloquea sin volver a llamar a la IA.
 */
export async function reconcileImageReplay(params: {
  orgId: string;
  terminalId: string;
  terminalName: string;
  imageSha256: string;
  imageDataUri?: string | null;
  source?: ScanSource;
}): Promise<ReconcileOutcome | null> {
  const previous = await prisma.receiptScan.findFirst({
    where: {
      organizationId: params.orgId,
      imageSha256: params.imageSha256,
    imageDataUri: params.imageDataUri,
      result: "VERIFIED",
      matchedNotificationId: { not: null },
    },
    include: { matchedNotification: { include: { claimedByTerminal: { select: { name: true } } } } },
    orderBy: { createdAt: "desc" },
  });
  if (!previous?.matchedNotification || !previous.rawExtraction) return null;
  const ctx: Ctx = {
    orgId: params.orgId,
    terminalId: params.terminalId,
    terminalName: params.terminalName,
    imageSha256: params.imageSha256,
    imageDataUri: params.imageDataUri,
    extraction: previous.rawExtraction as unknown as ReceiptExtraction,
    aiModel: "image-hash",
    source: params.source,
  };
  return finish(ctx, "ALREADY_CLAIMED", "danger", "¡COMPROBANTE YA USADO!",
    alreadyClaimedMessage(previous.matchedNotification), "IMAGE_HASH", previous.matchedNotification);
}
