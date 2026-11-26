import { Banknote, Building2, ShieldAlert, Store, TrendingUp } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { decToNumber } from "@/lib/money";
import { platformMetrics } from "@/lib/admin";
import { formatDateTimeEC, formatUSD } from "@/lib/format";
import { subscriptionState } from "@/lib/subscription";
import { OrgActions, type AdminOrgRow } from "./org-actions";

export default async function AdminHome() {
  const [m, orgs, claims, frauds] = await Promise.all([
    platformMetrics(),
    prisma.organization.findMany({
      orderBy: [{ isSandbox: "asc" }, { createdAt: "desc" }],
      select: {
        id: true, name: true, storeCode: true, ownerEmail: true, ownerWhatsapp: true, createdAt: true, isSandbox: true,
        plan: true, subscriptionStatus: true, trialEndsAt: true, currentPeriodEndsAt: true, monthlyPriceCents: true,
        _count: { select: { terminals: { where: { isActive: true } } } },
      },
    }),
    prisma.bankNotification.groupBy({ by: ["organizationId"], where: { status: "CLAIMED" }, _count: true, _sum: { amount: true }, _max: { claimedAt: true } }),
    prisma.receiptScan.groupBy({ by: ["organizationId"], where: { result: { not: "VERIFIED" } }, _count: true }),
  ]);
  const claimMap = new Map(claims.map((c) => [c.organizationId, c]));
  const fraudMap = new Map(frauds.map((f) => [f.organizationId, f._count]));

  const rows: AdminOrgRow[] = orgs.map((o) => {
    const s = subscriptionState(o);
    const c = claimMap.get(o.id);
    return {
      id: o.id,
      name: o.name,
      storeCode: o.storeCode,
      ownerEmail: o.ownerEmail,
      ownerWhatsapp: o.ownerWhatsapp,
      isSandbox: o.isSandbox,
      plan: o.plan,
      storedStatus: o.subscriptionStatus,
      status: s.status,
      blocked: s.blocked,
      statusDetail: s.endsAt ? `${s.status === "ACTIVE" ? "Vence" : s.status === "TRIAL_ACTIVE" ? "Prueba hasta" : s.status === "PAST_DUE" ? "Gracia hasta" : "Venció"} ${formatDateTimeEC(s.endsAt)}` : "",
      monthlyPriceCents: o.monthlyPriceCents,
      terminals: o._count.terminals,
      payments: c?._count ?? 0,
      volume: decToNumber(c?._sum.amount),
      frauds: fraudMap.get(o.id) ?? 0,
      lastActivity: c?._max.claimedAt ? formatDateTimeEC(c._max.claimedAt) : "—",
      createdAt: formatDateTimeEC(o.createdAt),
    };
  });

  const cards = [
    { icon: Building2, label: "Negocios activos", value: `${m.activeBusinesses}`, hint: `${m.businesses} registrados · ${m.trials} en prueba · ${m.blocked} bloqueados` },
    { icon: TrendingUp, label: "MRR estimado", value: formatUSD(m.mrrCents / 100), hint: `${m.paying} con plan pagado · ARR ${formatUSD((m.mrrCents * 12) / 100)}` },
    { icon: Banknote, label: "Pagos procesados", value: formatUSD(m.paymentsProcessed.amount), hint: `${m.paymentsProcessed.count} pagos · hoy ${formatUSD(m.paymentsToday.amount)}` },
    { icon: ShieldAlert, label: "Estafas bloqueadas", value: `${m.fraudBlocked.total}`, hint: `${m.fraudBlocked.today} hoy · ${m.activeTerminals} cajas activas` },
  ];

  return (
    <div className="space-y-8">
      <div>
        <p className="font-mono text-xs uppercase tracking-[0.2em] text-muted-foreground">Plataforma VeriPago</p>
        <h1 className="text-3xl font-extrabold tracking-tight">Panel maestro</h1>
      </div>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((c, i) => (
          <div key={c.label} className={i === 1 ? "relative overflow-hidden rounded-2xl bg-ink p-6 text-white" : "rounded-2xl border bg-card p-6"}>
            {i === 1 && <div className="grid-paper absolute inset-0 opacity-30" />}
            <p className={`relative flex items-center gap-2 text-xs font-semibold uppercase tracking-wider ${i === 1 ? "text-signal" : "text-muted-foreground"}`}>
              <c.icon className="size-4" /> {c.label}
            </p>
            <p className="relative mt-2 font-mono text-3xl font-bold tabular">{c.value}</p>
            <p className={`relative mt-1 text-xs ${i === 1 ? "text-white/60" : "text-muted-foreground"}`}>{c.hint}</p>
          </div>
        ))}
      </section>

      <section className="rounded-2xl border bg-card">
        <div className="flex flex-wrap items-center gap-2 border-b px-5 py-4">
          <Store className="size-4" />
          <h2 className="font-bold">Negocios</h2>
          <span className="text-xs text-muted-foreground">Planes: Emprende $9.99 · Negocio $24.99 · Cadena $59.00 al mes</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1080px] text-sm">
            <thead className="bg-muted/50 text-left text-xs uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-5 py-3 font-semibold">Negocio</th>
                <th className="px-3 py-3 font-semibold">Estado</th>
                <th className="px-3 py-3 font-semibold">Plan</th>
                <th className="px-3 py-3 text-right font-semibold">Uso</th>
                <th className="px-5 py-3 font-semibold">Acciones (1 clic)</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map((r) => (
                <OrgActions key={r.id} row={r} />
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
