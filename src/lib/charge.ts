// "Cobrar monto": lógica pura de coincidencia entre el cobro activo de la caja y los pagos del banco.
import type { PaymentDTO } from "./payments/serialize";

export const CHARGE_TTL_MS = 3 * 60_000;
/** Un pago cuenta para el cobro si llegó como máximo 30 s antes de crearlo (el cliente pudo pagar rápido). */
export const CHARGE_GRACE_MS = 30_000;

export type ActiveCharge = { id: number; amount: number; createdAt: number; expiresAt: number };

export function sameAmount(a: number, b: number) {
  return Math.round(a * 100) === Math.round(b * 100);
}

/** Pago disponible más reciente con el monto EXACTO del cobro, llegado durante (o justo antes de) el cobro. */
export function findChargeMatch(
  charge: ActiveCharge | null,
  available: Pick<PaymentDTO, "id" | "amount" | "receivedAt">[],
): (typeof available)[number] | null {
  if (!charge) return null;
  const candidates = available
    .filter((p) => sameAmount(p.amount, charge.amount) && new Date(p.receivedAt).getTime() >= charge.createdAt - CHARGE_GRACE_MS)
    .sort((a, b) => new Date(b.receivedAt).getTime() - new Date(a.receivedAt).getTime());
  return candidates[0] ?? null;
}

export function formatCountdown(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
