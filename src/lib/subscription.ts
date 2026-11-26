// Suscripción SaaS: planes, precios y estado efectivo (funciones puras, seguras en cliente y servidor).

export type PlanId = "TRIAL" | "EMPRENDE" | "NEGOCIO" | "CADENA";
export type StoredStatus = "TRIAL_ACTIVE" | "ACTIVE" | "PAST_DUE" | "SUSPENDED";
export type EffectiveStatus = "TRIAL_ACTIVE" | "TRIAL_EXPIRED" | "ACTIVE" | "PAST_DUE" | "SUSPENDED";

export const PLANS: Record<PlanId, { label: string; priceCents: number; terminals: number | null }> = {
  TRIAL: { label: "Prueba gratis", priceCents: 0, terminals: 2 },
  EMPRENDE: { label: "Emprende", priceCents: 999, terminals: 1 },
  NEGOCIO: { label: "Negocio", priceCents: 2499, terminals: 5 },
  CADENA: { label: "Cadena", priceCents: 5900, terminals: null },
};
export const PAID_PLANS: PlanId[] = ["EMPRENDE", "NEGOCIO", "CADENA"];

export const TRIAL_DAYS = 7;
export const BILLING_PERIOD_DAYS = 30;
/** Días de gracia después de vencer el mes pagado antes de bloquear la caja. */
export const GRACE_DAYS = 5;
const DAY = 86_400_000;

export type SubscriptionLike = {
  subscriptionStatus: StoredStatus;
  trialEndsAt: Date | string;
  currentPeriodEndsAt: Date | string | null;
};

export type SubscriptionState = {
  status: EffectiveStatus;
  /** true → la caja no puede reclamar ni escanear */
  blocked: boolean;
  endsAt: Date | null;
  daysLeft: number | null;
  title: string;
  message: string;
};

const d = (v: Date | string | null) => (v == null ? null : new Date(v));
const daysBetween = (a: Date, b: Date) => Math.ceil((a.getTime() - b.getTime()) / DAY);

export function subscriptionState(org: SubscriptionLike, now = new Date()): SubscriptionState {
  const trialEnd = d(org.trialEndsAt)!;
  const periodEnd = d(org.currentPeriodEndsAt);

  if (org.subscriptionStatus === "SUSPENDED") {
    return { status: "SUSPENDED", blocked: true, endsAt: null, daysLeft: null, title: "Servicio suspendido", message: "La cuenta de este negocio está suspendida. Renueva tu plan para seguir validando pagos." };
  }
  if (org.subscriptionStatus === "TRIAL_ACTIVE") {
    if (trialEnd > now) {
      const left = daysBetween(trialEnd, now);
      return { status: "TRIAL_ACTIVE", blocked: false, endsAt: trialEnd, daysLeft: left, title: `Prueba gratis: ${left} ${left === 1 ? "día" : "días"} restantes`, message: "Elige un plan antes de que termine tu prueba para no interrumpir tus cajas." };
    }
    return { status: "TRIAL_EXPIRED", blocked: true, endsAt: trialEnd, daysLeft: 0, title: "Tu prueba gratis terminó", message: "Activa un plan para que tus cajas sigan validando pagos." };
  }
  // ACTIVE / PAST_DUE
  if (org.subscriptionStatus === "ACTIVE" && (!periodEnd || periodEnd > now)) {
    return { status: "ACTIVE", blocked: false, endsAt: periodEnd, daysLeft: periodEnd ? daysBetween(periodEnd, now) : null, title: "Plan activo", message: "" };
  }
  const graceEnd = periodEnd ? new Date(periodEnd.getTime() + GRACE_DAYS * DAY) : now;
  const blocked = now >= graceEnd;
  return {
    status: "PAST_DUE",
    blocked,
    endsAt: graceEnd,
    daysLeft: blocked ? 0 : daysBetween(graceEnd, now),
    title: blocked ? "Pago pendiente: servicio pausado" : "Tu mensualidad está vencida",
    message: blocked
      ? "El mes pagado venció y terminó el período de gracia. Renueva para reactivar tus cajas."
      : `Renueva en los próximos ${daysBetween(graceEnd, now)} días para evitar que se pausen tus cajas.`,
  };
}

/** Enlace al WhatsApp de soporte de VeriPago con el mensaje de renovación listo. */
export function supportWhatsappLink(number: string | null, org: { name: string; storeCode: string }) {
  const text = encodeURIComponent(`Hola VeriPago 👋 Quiero renovar/activar el plan de "${org.name}" (código de tienda: ${org.storeCode}).`);
  return number ? `https://wa.me/${number}?text=${text}` : `https://wa.me/?text=${text}`;
}

export function formatPrice(cents: number) {
  return `$${(cents / 100).toFixed(2)}`;
}
