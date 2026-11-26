import Link from "next/link";
import { ArrowLeft, CheckCircle2, ShieldAlert, TriangleAlert } from "lucide-react";
import { requireTerminal } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { decToNumber } from "@/lib/money";
import { BANK_LABEL, formatTimeEC, formatUSD } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata = { title: "Historial del turno" };

const RESULT_LABEL: Record<string, string> = {
  VERIFIED: "Verificado",
  ALREADY_CLAIMED: "Ya usado",
  NOT_FOUND_IN_BANK: "No encontrado",
  AMOUNT_MISMATCH: "Monto alterado",
};

export default async function CashierHistoryPage() {
  const { session, terminal } = await requireTerminal();
  const since = new Date(session.shiftStartedAt);

  const [claimed, scans] = await Promise.all([
    prisma.bankNotification.findMany({
      where: { organizationId: session.orgId, claimedByTerminalId: terminal.id, claimedAt: { gte: since } },
      orderBy: { claimedAt: "desc" },
    }),
    prisma.receiptScan.findMany({
      where: { terminalId: terminal.id, createdAt: { gte: since }, result: { not: "VERIFIED" } },
      orderBy: { createdAt: "desc" },
      take: 30,
    }),
  ]);
  const total = claimed.reduce((s, n) => s + decToNumber(n.amount), 0);

  return (
    <div className="mx-auto max-w-3xl px-4 py-5">
      <Link href="/cashier" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Volver a la caja
      </Link>
      <h1 className="mt-4 text-2xl font-extrabold">Historial del turno</h1>
      <p className="text-sm text-muted-foreground">
        {terminal.name} · desde las {formatTimeEC(since)}
      </p>

      <div className="mt-5 grid grid-cols-2 gap-3">
        <div className="rounded-2xl bg-ok/15 p-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-signal">Cobrado y validado</p>
          <p className="mt-1 font-mono text-3xl font-bold tabular">{formatUSD(total)}</p>
          <p className="text-xs text-muted-foreground">{claimed.length} pagos</p>
        </div>
        <div className="rounded-2xl bg-danger/15 p-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-danger">Alertas</p>
          <p className="mt-1 font-mono text-3xl font-bold tabular">{scans.length}</p>
          <p className="text-xs text-muted-foreground">comprobantes rechazados</p>
        </div>
      </div>

      <h2 className="mt-8 font-mono text-[11px] uppercase tracking-[0.2em] text-muted-foreground">Pagos reclamados</h2>
      {claimed.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">Aún no has reclamado pagos en este turno.</p>
      ) : (
        <ul className="mt-2 divide-y divide-white/5 rounded-2xl border border-white/10">
          {claimed.map((n) => (
            <li key={n.id} className="flex items-center gap-3 px-4 py-3">
              <CheckCircle2 className="size-5 shrink-0 text-ok" />
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{n.senderName ?? "—"}</p>
                <p className="text-xs text-muted-foreground">
                  {BANK_LABEL[n.bankSource]} · Ref. {n.referenceNumber}
                </p>
              </div>
              <div className="text-right">
                <p className="font-mono font-bold tabular">{formatUSD(decToNumber(n.amount))}</p>
                <p className="text-xs text-muted-foreground">{n.claimedAt && formatTimeEC(n.claimedAt)}</p>
              </div>
            </li>
          ))}
        </ul>
      )}

      {scans.length > 0 && (
        <>
          <h2 className="mt-8 font-mono text-[11px] uppercase tracking-[0.2em] text-muted-foreground">Comprobantes rechazados</h2>
          <ul className="mt-2 divide-y divide-white/5 rounded-2xl border border-white/10">
            {scans.map((s) => (
              <li key={s.id} className="flex items-start gap-3 px-4 py-3">
                {s.result === "NOT_FOUND_IN_BANK" ? (
                  <TriangleAlert className="mt-0.5 size-5 shrink-0 text-warn" />
                ) : (
                  <ShieldAlert className="mt-0.5 size-5 shrink-0 text-danger" />
                )}
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">
                    {RESULT_LABEL[s.result]} · <span className="font-mono tabular">{s.extractedAmount ? formatUSD(decToNumber(s.extractedAmount)) : "—"}</span>
                  </p>
                  <p className="text-xs text-muted-foreground">{s.message}</p>
                </div>
                <span className="shrink-0 text-xs text-muted-foreground">{formatTimeEC(s.createdAt)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
