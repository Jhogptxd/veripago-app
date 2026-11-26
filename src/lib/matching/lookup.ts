import "server-only";
import { prisma } from "@/lib/prisma";
import { decToNumber, toDecimal } from "@/lib/money";
import { formatUSD } from "@/lib/format";
import { serializePayment, type PaymentDTO } from "@/lib/payments/serialize";
import type { ReceiptExtraction } from "@/lib/ai/receipt-ocr";
import { alreadyClaimedMessage, finish, type ReconcileOutcome } from "./reconciler";

/**
 * "Verificar por N° de Comprobante": el cajero digita los últimos 4–6 dígitos que ve en el
 * celular del cliente + el monto exacto, y se cruzan con los pagos bancarios reales recibidos.
 *
 *  - Coincide y está disponible  → MATCH_AVAILABLE (se reclama en 1 toque con /api/payments/claim)
 *  - Coincide pero ya se usó     → ALREADY_CLAIMED (pantalla roja)
 *  - Existe con otro monto       → AMOUNT_MISMATCH (pantalla roja)
 *  - No existe en el banco       → NOT_FOUND_IN_BANK (pantalla roja)
 * Los intentos sospechosos quedan registrados como escaneo (source DIGITS) para el dueño.
 */

export const LOOKUP_WINDOW_DAYS = 30;

export type LookupOutcome =
  | { kind: "MATCH_AVAILABLE"; payment: PaymentDTO; otherCandidates: number }
  | ({ kind: "RESULT" } & ReconcileOutcome);

export async function lookupByDigits(params: {
  orgId: string;
  terminal: { id: string; name: string };
  digits: string;
  amount: number;
}): Promise<LookupOutcome> {
  const { orgId, terminal, digits, amount } = params;
  const since = new Date(Date.now() - LOOKUP_WINDOW_DAYS * 86_400_000);
  const candidates = await prisma.bankNotification.findMany({
    where: { organizationId: orgId, referenceNumber: { endsWith: digits }, receivedAt: { gte: since } },
    include: { claimedByTerminal: { select: { name: true } } },
    orderBy: { receivedAt: "desc" },
    take: 20,
  });
  const dec = toDecimal(amount);
  const sameAmount = candidates.filter((c) => c.amount.equals(dec));

  const available = sameAmount.filter((c) => c.status === "AVAILABLE");
  if (available.length > 0) {
    return { kind: "MATCH_AVAILABLE", payment: serializePayment(available[0]), otherCandidates: available.length - 1 };
  }

  // Lo demás se registra como intento (evidencia para el panel del dueño)
  const extraction: ReceiptExtraction = {
    is_bank_receipt: true,
    bank_detected: null,
    amount,
    reference_number: `…${digits}`,
    sender_name: null,
    date_time_string: null,
    transfer_type: null,
    visual_tampering_suspected: false,
    tampering_reasons: [],
  };
  const ctx = { orgId, terminalId: terminal.id, terminalName: terminal.name, extraction, aiModel: "digitos", source: "DIGITS" as const };

  if (sameAmount.length > 0) {
    const used = sameAmount[0];
    return { kind: "RESULT", ...(await finish(ctx, "ALREADY_CLAIMED", "danger", "¡COMPROBANTE YA USADO!", alreadyClaimedMessage(used), "REFERENCE", used)) };
  }
  if (candidates.length > 0) {
    const real = candidates[0];
    return {
      kind: "RESULT",
      ...(await finish(
        ctx,
        "AMOUNT_MISMATCH",
        "danger",
        "¡MONTO NO COINCIDE!",
        `El comprobante terminado en …${digits} existe, pero el banco registró ${formatUSD(decToNumber(real.amount))}, no ${formatUSD(amount)}. Posible captura editada: cobra el monto real.`,
        "REFERENCE",
        real,
      )),
    };
  }
  return {
    kind: "RESULT",
    ...(await finish(
      ctx,
      "NOT_FOUND_IN_BANK",
      "danger",
      "PAGO NO ENCONTRADO",
      `No hay ningún pago de ${formatUSD(amount)} con comprobante terminado en …${digits} en la cuenta del negocio. Posible captura falsa o transferencia que aún no se acredita.`,
      null,
      null,
    )),
  };
}
