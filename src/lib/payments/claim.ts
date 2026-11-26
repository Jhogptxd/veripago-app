import "server-only";
import { prisma } from "@/lib/prisma";
import { publish } from "@/lib/realtime/bus";
import { serializePayment, type PaymentDTO } from "./serialize";

export type ClaimResult =
  | { ok: true; payment: PaymentDTO }
  | { ok: false; code: "NOT_FOUND" | "ALREADY_CLAIMED" | "FLAGGED"; payment: PaymentDTO | null; message: string };

/**
 * Modo 1 — Monitor de Caja: "Reclamar Pago".
 * Actualización condicional (status = AVAILABLE) → ninguna otra caja puede volver a usarlo.
 * Se registra el nombre exacto de la caja/motorizado que lo reclamó.
 */
export async function claimPayment(
  orgId: string,
  terminal: { id: string; name: string },
  notificationId: string,
): Promise<ClaimResult> {
  const upd = await prisma.bankNotification.updateMany({
    where: { id: notificationId, organizationId: orgId, status: "AVAILABLE" },
    data: { status: "CLAIMED", claimedAt: new Date(), claimedByTerminalId: terminal.id, claimedByName: terminal.name },
  });

  const n = await prisma.bankNotification.findFirst({
    where: { id: notificationId, organizationId: orgId },
    include: { claimedByTerminal: { select: { name: true } } },
  });
  if (!n) return { ok: false, code: "NOT_FOUND", payment: null, message: "Pago no encontrado" };

  if (upd.count === 1) {
    await publish(orgId, { type: "payment.claimed", id: n.id });
    return { ok: true, payment: serializePayment(n) };
  }
  if (n.status === "FLAGGED") {
    return { ok: false, code: "FLAGGED", payment: serializePayment(n), message: "Pago bloqueado por el dueño como sospechoso" };
  }
  return {
    ok: false,
    code: "ALREADY_CLAIMED",
    payment: serializePayment(n),
    message: `Este pago ya fue reclamado por ${n.claimedByName ?? n.claimedByTerminal?.name ?? "otra caja"}`,
  };
}
