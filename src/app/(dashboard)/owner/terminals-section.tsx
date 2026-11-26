import { Bike, ShieldAlert, Store } from "lucide-react";
import type { Organization } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { decToNumber } from "@/lib/money";
import { formatTimeEC, formatUSD, startOfTodayEcuador } from "@/lib/format";
import { CopyButton } from "@/components/copy-button";
import { cn } from "@/lib/utils";
import { toggleTerminal } from "./actions";
import { CreateTerminalForm, ResetPinForm } from "./terminal-forms";

/** "Mis Cajas y Motorizados": crear, activar/desactivar y cambiar PIN de cada punto de cobro. */
export async function TerminalsSection({ org }: { org: Organization }) {
  const today = startOfTodayEcuador();
  const [terminals, claimsToday, alertsToday] = await Promise.all([
    prisma.cashierTerminal.findMany({ where: { organizationId: org.id }, orderBy: [{ isActive: "desc" }, { createdAt: "asc" }] }),
    prisma.bankNotification.groupBy({
      by: ["claimedByTerminalId"],
      where: { organizationId: org.id, status: "CLAIMED", claimedAt: { gte: today } },
      _count: true,
      _sum: { amount: true },
      _max: { claimedAt: true },
    }),
    prisma.receiptScan.groupBy({
      by: ["terminalId"],
      where: { organizationId: org.id, createdAt: { gte: today }, result: { not: "VERIFIED" } },
      _count: true,
    }),
  ]);
  const claims = new Map(claimsToday.map((c) => [c.claimedByTerminalId, c]));
  const alerts = new Map(alertsToday.map((a) => [a.terminalId, a._count]));
  const cashierUrl = `/cashier-pin?tienda=${org.storeCode}`;

  return (
    <section id="cajas" className="scroll-mt-24 space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold tracking-tight">Mis Cajas y Motorizados</h2>
          <p className="text-sm text-muted-foreground">
            Cada caja o repartidor entra en <code className="font-mono">/cashier-pin</code> con el código de tienda y su PIN. El PIN
            identifica automáticamente quién cobra.
          </p>
        </div>
        <div className="flex items-center gap-2 rounded-xl bg-ink px-4 py-2 text-white">
          <span className="text-xs text-white/60">Código de tienda</span>
          <span className="font-mono font-bold">{org.storeCode}</span>
          <CopyButton value={org.storeCode} />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {terminals.map((t) => {
          const c = claims.get(t.id);
          const a = alerts.get(t.id) ?? 0;
          const Icon = t.kind === "MOTORIZADO" ? Bike : Store;
          return (
            <article key={t.id} className={cn("flex flex-col gap-3 rounded-2xl border bg-card p-5", !t.isActive && "opacity-60")}>
              <div className="flex items-start gap-3">
                <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-xl", t.isActive ? "bg-accent text-accent-foreground" : "bg-muted text-muted-foreground")}>
                  <Icon className="size-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-bold">{t.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {t.kind === "MOTORIZADO" ? "Motorizado" : "Caja"} ·{" "}
                    <span className={t.isActive ? "font-semibold text-ok" : "font-semibold"}>{t.isActive ? "Activa" : "Desactivada"}</span>
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2 rounded-xl bg-muted/60 p-3 text-xs">
                <div>
                  <p className="text-muted-foreground">Cobrado hoy</p>
                  <p className="font-mono text-base font-bold tabular">{formatUSD(decToNumber(c?._sum.amount))}</p>
                  <p className="text-muted-foreground">{c?._count ?? 0} pagos{c?._max.claimedAt ? ` · último ${formatTimeEC(c._max.claimedAt)}` : ""}</p>
                </div>
                <div>
                  <p className="text-muted-foreground">Alertas hoy</p>
                  <p className={cn("flex items-center gap-1 font-mono text-base font-bold tabular", a > 0 && "text-danger")}>
                    {a > 0 && <ShieldAlert className="size-4" />}
                    {a}
                  </p>
                </div>
              </div>
              <div className="mt-auto flex flex-wrap items-center justify-between gap-2">
                <ResetPinForm id={t.id} />
                <form action={toggleTerminal}>
                  <input type="hidden" name="id" value={t.id} />
                  <button
                    className={cn(
                      "rounded-lg border px-2.5 py-1.5 text-xs font-semibold",
                      t.isActive ? "hover:border-danger hover:text-danger" : "border-ok text-ok",
                    )}
                  >
                    {t.isActive ? "Desactivar" : "Activar"}
                  </button>
                </form>
              </div>
            </article>
          );
        })}
        <CreateTerminalForm />
      </div>
      <p className="text-xs text-muted-foreground">
        Enlace directo para tus cajeros:{" "}
        <a href={cashierUrl} className="font-mono font-semibold text-foreground underline">
          {cashierUrl}
        </a>
      </p>
    </section>
  );
}
