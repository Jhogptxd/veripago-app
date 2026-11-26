// Cierre de turno: tipos y formato del mensaje de WhatsApp (seguro para cliente y servidor).
import { BANK_LABEL, formatDateTimeEC, formatTimeEC, formatUSD } from "./format";

export const SHIFT_BANKS = ["DEUNA", "PICHINCHA", "GUAYAQUIL", "PRODUBANCO"] as const;

export type ShiftBankLine = { bank: string; label: string; count: number; total: number };

export type ShiftSummary = {
  orgName: string;
  terminalName: string;
  from: string; // ISO
  to: string; // ISO
  lines: ShiftBankLine[]; // siempre DeUna, Pichincha, Guayaquil, Produbanco (+ otros si hay)
  count: number;
  total: number;
  fraudBlocked: number;
  ownerWhatsapp: string | null;
};

/** "0991234567" | "+593 99 123 4567" → "593991234567" (formato wa.me). */
export function normalizeEcuadorWhatsapp(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let d = raw.replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.length === 10 && d.startsWith("0")) d = `593${d.slice(1)}`;
  if (d.length === 9 && d.startsWith("9")) d = `593${d}`;
  return /^\d{10,15}$/.test(d) ? d : null;
}

export function buildShiftMessage(s: ShiftSummary): string {
  const lines = [
    `*Cierre de turno · VeriPago*`,
    `${s.orgName} — ${s.terminalName}`,
    `${formatDateTimeEC(s.from)} a ${formatTimeEC(s.to)}`,
    ``,
    ...s.lines.map((l) => `• ${l.label}: ${l.count} ${l.count === 1 ? "pago" : "pagos"} · ${formatUSD(l.total)}`),
    ``,
    `*Total validado por el banco: ${formatUSD(s.total)}* (${s.count} ${s.count === 1 ? "transacción" : "transacciones"})`,
    s.fraudBlocked > 0
      ? `⚠️ Intentos de estafa bloqueados: ${s.fraudBlocked}`
      : `✅ Sin intentos de estafa en el turno`,
  ];
  return lines.join("\n");
}

export function whatsappLink(s: ShiftSummary): string {
  const text = encodeURIComponent(buildShiftMessage(s));
  return s.ownerWhatsapp ? `https://wa.me/${s.ownerWhatsapp}?text=${text}` : `https://wa.me/?text=${text}`;
}

export function bankLabel(bank: string) {
  return BANK_LABEL[bank] ?? bank;
}
