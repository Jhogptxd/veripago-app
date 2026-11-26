// Formateo seguro para cliente y servidor (sin dependencias de Prisma).

const usd = new Intl.NumberFormat("es-EC", { style: "currency", currency: "USD" });

export function formatUSD(n: number): string {
  return usd.format(n);
}

/** Ecuador continental: UTC-5, sin horario de verano. */
export const EC_OFFSET_MIN = -5 * 60;

/** Inicio del día actual en Ecuador, expresado como Date UTC. */
export function startOfTodayEcuador(now = new Date()): Date {
  const local = new Date(now.getTime() + EC_OFFSET_MIN * 60_000);
  local.setUTCHours(0, 0, 0, 0);
  return new Date(local.getTime() - EC_OFFSET_MIN * 60_000);
}

const timeFmt = new Intl.DateTimeFormat("es-EC", {
  timeZone: "America/Guayaquil",
  hour: "2-digit",
  minute: "2-digit",
});
const dateTimeFmt = new Intl.DateTimeFormat("es-EC", {
  timeZone: "America/Guayaquil",
  day: "2-digit",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

export function formatTimeEC(d: Date | string | number) {
  return timeFmt.format(new Date(d));
}
export function formatDateTimeEC(d: Date | string | number) {
  return dateTimeFmt.format(new Date(d));
}

export function minutesAgo(d: Date | string | number, now = Date.now()) {
  return Math.max(0, Math.round((now - new Date(d).getTime()) / 60_000));
}

export function relativeMinutes(d: Date | string | number) {
  const m = minutesAgo(d);
  if (m < 1) return "hace segundos";
  if (m === 1) return "hace 1 minuto";
  if (m < 60) return `hace ${m} minutos`;
  const h = Math.round(m / 60);
  return h === 1 ? "hace 1 hora" : `hace ${h} horas`;
}

export const BANK_LABEL: Record<string, string> = {
  DEUNA: "DeUna!",
  PICHINCHA: "Banco Pichincha",
  GUAYAQUIL: "Banco Guayaquil",
  PRODUBANCO: "Produbanco",
  JEP: "JEP",
  OTRO: "Otro banco",
};
