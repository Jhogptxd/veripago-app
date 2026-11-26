import "server-only";
import * as z from "zod";
import { prisma } from "@/lib/prisma";
import { decToNumber } from "@/lib/money";
import { publish } from "@/lib/realtime/bus";
import { startOfTodayEcuador } from "@/lib/format";
import { BILLING_PERIOD_DAYS, PLANS, subscriptionState, type PlanId } from "@/lib/subscription";

const DAY = 86_400_000;

/** Métricas globales del SaaS (excluye el negocio sandbox de la demo pública). */
export async function platformMetrics() {
  const real = { isSandbox: false };
  const today = startOfTodayEcuador();
  const [orgs, claimedAll, claimedToday, fraudAll, fraudToday, terminals] = await Promise.all([
    prisma.organization.findMany({
      where: real,
      select: { plan: true, subscriptionStatus: true, trialEndsAt: true, currentPeriodEndsAt: true, monthlyPriceCents: true },
    }),
    prisma.bankNotification.aggregate({ where: { status: "CLAIMED", organization: real }, _count: true, _sum: { amount: true } }),
    prisma.bankNotification.aggregate({ where: { status: "CLAIMED", claimedAt: { gte: today }, organization: real }, _count: true, _sum: { amount: true } }),
    prisma.receiptScan.count({ where: { result: { not: "VERIFIED" }, organization: real } }),
    prisma.receiptScan.count({ where: { result: { not: "VERIFIED" }, createdAt: { gte: today }, organization: real } }),
    prisma.cashierTerminal.count({ where: { isActive: true, organization: real } }),
  ]);
  const states = orgs.map((o) => ({ o, s: subscriptionState(o) }));
  const active = states.filter((x) => !x.s.blocked);
  // MRR estimado: negocios con plan pagado que no están bloqueados (ACTIVE o en gracia)
  const mrrCents = states
    .filter((x) => (x.s.status === "ACTIVE" || x.s.status === "PAST_DUE") && !x.s.blocked && x.o.plan !== "TRIAL")
    .reduce((sum, x) => sum + x.o.monthlyPriceCents, 0);
  return {
    businesses: orgs.length,
    activeBusinesses: active.length,
    trials: states.filter((x) => x.s.status === "TRIAL_ACTIVE").length,
    paying: states.filter((x) => x.s.status === "ACTIVE").length,
    blocked: states.filter((x) => x.s.blocked).length,
    mrrCents,
    activeTerminals: terminals,
    paymentsProcessed: { count: claimedAll._count, amount: decToNumber(claimedAll._sum.amount) },
    paymentsToday: { count: claimedToday._count, amount: decToNumber(claimedToday._sum.amount) },
    fraudBlocked: { total: fraudAll, today: fraudToday },
  };
}

export const AdminActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("set_plan"), plan: z.enum(["EMPRENDE", "NEGOCIO", "CADENA"]) }),
  z.object({ action: z.literal("activate_month") }),
  z.object({ action: z.literal("extend_trial"), days: z.number().int().min(1).max(60).default(7) }),
  z.object({ action: z.literal("suspend") }),
  z.object({ action: z.literal("reactivate") }),
]);
export type AdminAction = z.infer<typeof AdminActionSchema>;

/** Acciones de facturación del fundador sobre un negocio (1 clic en /admin). */
export async function applyAdminAction(orgId: string, a: AdminAction) {
  const org = await prisma.organization.findUnique({ where: { id: orgId } });
  if (!org) return null;
  const now = Date.now();

  let data: Parameters<typeof prisma.organization.update>[0]["data"];
  switch (a.action) {
    case "set_plan":
      data = { plan: a.plan, monthlyPriceCents: PLANS[a.plan as PlanId].priceCents };
      break;
    case "activate_month": {
      // Suma 30 días desde hoy o desde el fin del mes vigente (si pagó por adelantado)
      const base = Math.max(now, org.currentPeriodEndsAt?.getTime() ?? 0);
      const plan = org.plan === "TRIAL" ? "EMPRENDE" : org.plan;
      data = {
        subscriptionStatus: "ACTIVE",
        plan,
        monthlyPriceCents: PLANS[plan].priceCents,
        currentPeriodEndsAt: new Date(base + BILLING_PERIOD_DAYS * DAY),
      };
      break;
    }
    case "extend_trial": {
      const base = Math.max(now, org.trialEndsAt.getTime());
      data = { subscriptionStatus: "TRIAL_ACTIVE", plan: "TRIAL", trialEndsAt: new Date(base + a.days * DAY) };
      break;
    }
    case "suspend":
      data = { subscriptionStatus: "SUSPENDED" };
      break;
    case "reactivate": {
      // Vuelve a ACTIVE si tiene mes vigente; si no, a la prueba (si sigue vigente) o a ACTIVE por 30 días
      const periodValid = org.currentPeriodEndsAt && org.currentPeriodEndsAt.getTime() > now;
      const trialValid = org.trialEndsAt.getTime() > now;
      data = periodValid
        ? { subscriptionStatus: "ACTIVE" }
        : trialValid && org.plan === "TRIAL"
          ? { subscriptionStatus: "TRIAL_ACTIVE" }
          : { subscriptionStatus: "ACTIVE", currentPeriodEndsAt: new Date(now + BILLING_PERIOD_DAYS * DAY) };
      break;
    }
  }
  const updated = await prisma.organization.update({ where: { id: orgId }, data });
  // Las cajas abiertas de ese negocio se bloquean o desbloquean en vivo
  await publish(orgId, { type: "settings.updated" });
  return updated;
}
