import Link from "next/link";
import { ArrowUpRight, Ban, CheckCircle2, FileSpreadsheet, Inbox, ShieldAlert, TriangleAlert } from "lucide-react";
import { BankEmailCard } from "./bank-email-card";
import { WhatsappForm } from "./whatsapp-form";
import { TerminalsSection } from "./terminals-section";
import { PaymentProfileForm } from "./payment-profile-form";
import { CaptureButton, type CaptureMeta } from "./capture-viewer";
import { profileFromOrg } from "@/lib/payment-profile";
import { PartyPopper } from "lucide-react";
import { requireOwner } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { decToNumber } from "@/lib/money";
import { BANK_LABEL, formatDateTimeEC, formatTimeEC, formatUSD, startOfTodayEcuador } from "@/lib/format";
import { cn } from "@/lib/utils";
import { setPaymentFlag } from "./actions";

export const metadata = { title: "Resumen del día" };

const RESULT_LABEL: Record<string, { label: string; tone: string }> = {
  ALREADY_CLAIMED: { label: "Comprobante reutilizado", tone: "text-danger" },
  NOT_FOUND_IN_BANK: { label: "No llegó al banco", tone: "text-warn" },
  AMOUNT_MISMATCH: { label: "Monto alterado", tone: "text-danger" },
};

const STATUS_STYLE: Record<string, string> = {
  AVAILABLE: "bg-accent text-accent-foreground",
  CLAIMED: "bg-muted text-muted-foreground",
  FLAGGED: "bg-danger-soft text-danger",
};
const STATUS_LABEL: Record<string, string> = { AVAILABLE: "Por reclamar", CLAIMED: "Reclamado", FLAGGED: "Bloqueado" };

export default async function OwnerHomePage({ searchParams }: { searchParams: Promise<{ bienvenida?: string }> }) {
  const { org } = await requireOwner();
  const today = startOfTodayEcuador();
  const bienvenida = (await searchParams).bienvenida === "1";

  const [claimedAgg, availableAgg, fraudCount, frauds, notifications, logs, terminalsCount, shiftCloses] = await Promise.all([
    prisma.bankNotification.aggregate({
      where: { organizationId: org.id, status: "CLAIMED", claimedAt: { gte: today } },
      _sum: { amount: true },
      _count: true,
    }),
    prisma.bankNotification.aggregate({
      where: { organizationId: org.id, status: "AVAILABLE" },
      _sum: { amount: true },
      _count: true,
    }),
    prisma.receiptScan.count({
      where: { organizationId: org.id, createdAt: { gte: today }, result: { in: ["ALREADY_CLAIMED", "AMOUNT_MISMATCH", "NOT_FOUND_IN_BANK"] } },
    }),
    prisma.receiptScan.findMany({
      where: { organizationId: org.id, result: { not: "VERIFIED" } },
      include: { terminal: { select: { name: true } } },
      omit: { imageDataUri: true }, // la captura se descarga solo al abrir "Ver captura"
      orderBy: { createdAt: "desc" },
      take: 8,
    }),
    prisma.bankNotification.findMany({
      where: { organizationId: org.id },
      include: { claimedByTerminal: { select: { name: true } } },
      orderBy: { receivedAt: "desc" },
      take: 12,
    }),
    prisma.inboundEmailLog.findMany({
      where: { organizationId: org.id, status: { not: "PARSED" } },
      orderBy: { createdAt: "desc" },
      take: 5,
    }),
    prisma.cashierTerminal.count({ where: { organizationId: org.id, isActive: true } }),
    prisma.shiftClose.findMany({
      where: { organizationId: org.id, createdAt: { gte: today } },
      orderBy: { createdAt: "desc" },
      take: 6,
    }),
  ]);

  const recentScans = await prisma.receiptScan.findMany({
    where: { organizationId: org.id },
    include: { terminal: { select: { name: true } } },
    omit: { imageDataUri: true },
    orderBy: { createdAt: "desc" },
    take: 8,
  });
  // Qué escaneos tienen captura guardada (sin traer las imágenes)
  const withCapture = new Set(
    (
      await prisma.receiptScan.findMany({
        where: { id: { in: [...frauds, ...recentScans].map((s) => s.id) }, imageDataUri: { not: null } },
        select: { id: true },
      })
    ).map((s) => s.id),
  );
  const captureMeta = (s: (typeof recentScans)[number]): CaptureMeta => {
    const raw = (s.rawExtraction ?? {}) as { tampering_reasons?: string[] };
    return {
      scanId: s.id,
      title: `${RESULT_LABEL[s.result]?.label ?? "Pago verificado"}${s.extractedAmount ? ` · ${formatUSD(decToNumber(s.extractedAmount))}` : ""}`,
      subtitle: `${s.terminalName ?? s.terminal.name} · ${formatDateTimeEC(s.createdAt)}${s.extractedReference ? ` · Ref. ${s.extractedReference}` : ""}`,
      tone: s.result === "VERIFIED" ? "ok" : s.result === "NOT_FOUND_IN_BANK" ? "warn" : "danger",
      reasons: Array.isArray(raw.tampering_reasons) ? raw.tampering_reasons : [],
    };
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-[0.2em] text-muted-foreground">Hoy · {formatDateTimeEC(new Date()).split(",")[0]}</p>
          <h1 className="text-3xl font-extrabold tracking-tight">{org.name}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Link href="/cashier-pin" className="inline-flex items-center gap-1 text-sm font-semibold text-ok hover:underline">
            Abrir pantalla de caja <ArrowUpRight className="size-4" />
          </Link>
          <a
            href="/api/owner/export"
            download
            className="inline-flex items-center gap-2 rounded-lg bg-ink px-4 py-2 text-sm font-semibold text-white hover:bg-ink-2"
          >
            <FileSpreadsheet className="size-4" /> Exportar día a Excel (CSV)
          </a>
        </div>
      </div>

      {bienvenida && (
        <div className="flex flex-wrap items-center gap-4 rounded-2xl border-2 border-ok bg-ok-soft p-5">
          <PartyPopper className="size-8 shrink-0 text-ok" />
          <div className="min-w-0 flex-1">
            <p className="text-lg font-extrabold">¡{org.name} ya está en VeriPago!</p>
            <p className="text-sm text-muted-foreground">
              Código de tienda <b className="font-mono text-foreground">{org.storeCode}</b> · tu primera caja ya puede entrar en{" "}
              <code className="font-mono text-foreground">/cashier-pin</code> con su PIN. Ahora conecta el correo de tu banco (paso 1 abajo).
            </p>
          </div>
        </div>
      )}

      <BankEmailCard org={org} />

      {/* Métricas */}
      <section className="grid gap-4 md:grid-cols-3">
        <div className="relative overflow-hidden rounded-2xl bg-ink p-6 text-white md:col-span-1">
          <div className="grid-paper absolute inset-0 opacity-30" />
          <p className="relative text-xs font-semibold uppercase tracking-wider text-signal">Validado hoy</p>
          <p className="relative mt-2 font-mono text-4xl font-bold tabular">{formatUSD(decToNumber(claimedAgg._sum.amount))}</p>
          <p className="relative mt-1 text-sm text-white/60">{claimedAgg._count} pagos confirmados por el banco</p>
        </div>
        <Metric
          icon={<Inbox className="size-5" />}
          label="Por reclamar en caja"
          value={formatUSD(decToNumber(availableAgg._sum.amount))}
          hint={`${availableAgg._count} pagos acreditados sin asignar`}
        />
        <Metric
          icon={<ShieldAlert className="size-5" />}
          label="Intentos de estafa bloqueados hoy"
          value={String(fraudCount)}
          hint={`${terminalsCount} cajas/motorizados activos`}
          danger={fraudCount > 0}
        />
      </section>

      <TerminalsSection org={org} />

      <PaymentProfileForm initial={profileFromOrg(org)} businessName={org.name} />

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] [&>*]:min-w-0">
        {/* Notificaciones bancarias */}
        <section className="rounded-2xl border bg-card">
          <div className="flex items-center justify-between border-b px-5 py-4">
            <h2 className="font-bold">Notificaciones del banco</h2>
            <span className="text-xs text-muted-foreground">Últimas 12</span>
          </div>
          {notifications.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-muted-foreground">Sin notificaciones todavía.</p>
          ) : (
            <ul className="divide-y">
              {notifications.map((n) => (
                <li key={n.id} className="flex items-center gap-4 px-5 py-3">
                  <div className="w-24 shrink-0 font-mono font-bold tabular">{formatUSD(decToNumber(n.amount))}</div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{n.senderName ?? "—"}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {BANK_LABEL[n.bankSource]} · Ref. {n.referenceNumber} · {formatTimeEC(n.receivedAt)}
                      {(n.claimedByName ?? n.claimedByTerminal?.name) && ` · ${n.claimedByName ?? n.claimedByTerminal?.name}`}
                    </p>
                  </div>
                  <span className={cn("shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold", STATUS_STYLE[n.status])}>
                    {STATUS_LABEL[n.status]}
                  </span>
                  {n.status !== "CLAIMED" && (
                    <form action={setPaymentFlag}>
                      <input type="hidden" name="id" value={n.id} />
                      <input type="hidden" name="flag" value={n.status === "AVAILABLE" ? "1" : "0"} />
                      <button
                        className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                        title={n.status === "AVAILABLE" ? "Bloquear como sospechoso" : "Liberar pago"}
                      >
                        {n.status === "AVAILABLE" ? <Ban className="size-4" /> : <CheckCircle2 className="size-4" />}
                      </button>
                    </form>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        <div className="space-y-8">
          <WhatsappForm current={org.ownerWhatsapp} />

          {/* Cierres de turno */}
          <section className="rounded-2xl border bg-card">
            <div className="border-b px-5 py-4">
              <h2 className="font-bold">Cierres de turno de hoy</h2>
            </div>
            {shiftCloses.length === 0 ? (
              <p className="px-5 py-6 text-center text-sm text-muted-foreground">Ninguna caja ha cerrado turno todavía.</p>
            ) : (
              <ul className="divide-y">
                {shiftCloses.map((s) => (
                  <li key={s.id} className="flex items-center gap-3 px-5 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{s.terminalName}</p>
                      <p className="text-xs text-muted-foreground">
                        {formatTimeEC(s.createdAt)} · {s.paymentsCount} pagos · {s.channel === "WHATSAPP" ? "enviado por WhatsApp" : "al cerrar caja"}
                        {s.fraudBlocked > 0 && ` · ${s.fraudBlocked} alertas`}
                      </p>
                    </div>
                    <span className="font-mono font-bold tabular">{formatUSD(decToNumber(s.totalAmount))}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Fraudes */}
          <section className="rounded-2xl border bg-card">
            <div className="border-b px-5 py-4">
              <h2 className="font-bold">Intentos de estafa bloqueados</h2>
            </div>
            {frauds.length === 0 ? (
              <p className="px-5 py-8 text-center text-sm text-muted-foreground">Ningún intento detectado. 🎉</p>
            ) : (
              <ul className="divide-y">
                {frauds.map((f) => (
                  <li key={f.id} className="flex gap-3 px-5 py-3">
                    {f.result === "NOT_FOUND_IN_BANK" ? (
                      <TriangleAlert className="mt-0.5 size-5 shrink-0 text-warn" />
                    ) : (
                      <ShieldAlert className="mt-0.5 size-5 shrink-0 text-danger" />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className={cn("text-sm font-bold", RESULT_LABEL[f.result]?.tone)}>
                        {RESULT_LABEL[f.result]?.label}{" "}
                        <span className="font-mono text-foreground tabular">
                          {f.extractedAmount ? formatUSD(decToNumber(f.extractedAmount)) : ""}
                        </span>
                      </p>
                      <p className="line-clamp-2 text-xs text-muted-foreground">{f.message}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {f.terminalName ?? f.terminal.name} · {formatDateTimeEC(f.createdAt)}
                        {f.tamperingSuspected && " · señales de edición"}
                      </p>
                    </div>
                    {withCapture.has(f.id) && <CaptureButton meta={captureMeta(f)} />}
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Escaneos recientes (todos los resultados) */}
          <section className="rounded-2xl border bg-card">
            <div className="border-b px-5 py-4">
              <h2 className="font-bold">Escaneos recientes</h2>
            </div>
            {recentScans.length === 0 ? (
              <p className="px-5 py-6 text-center text-sm text-muted-foreground">Aún no se ha escaneado ningún comprobante.</p>
            ) : (
              <ul className="divide-y">
                {recentScans.map((s) => (
                  <li key={s.id} className="flex items-center gap-3 px-5 py-2.5">
                    <span
                      className={cn(
                        "size-2 shrink-0 rounded-full",
                        s.result === "VERIFIED" ? "bg-ok" : s.result === "NOT_FOUND_IN_BANK" ? "bg-warn" : "bg-danger",
                      )}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">
                        {s.result === "VERIFIED" ? "Verificado" : RESULT_LABEL[s.result]?.label}{" "}
                        <span className="font-mono tabular">{s.extractedAmount ? formatUSD(decToNumber(s.extractedAmount)) : ""}</span>
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        {s.terminalName ?? s.terminal.name} · {formatTimeEC(s.createdAt)} · {s.source === "SIMULATOR" ? "simulador" : "cámara"}
                      </p>
                    </div>
                    {withCapture.has(s.id) ? (
                      <CaptureButton meta={captureMeta(s)} />
                    ) : (
                      <span className="text-[11px] text-muted-foreground">sin imagen</span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Bitácora de correos no procesados */}
          {logs.length > 0 && (
            <section className="rounded-2xl border bg-card">
              <div className="border-b px-5 py-4">
                <h2 className="font-bold">Correos no convertidos en pago</h2>
              </div>
              <ul className="divide-y text-sm">
                {logs.map((l) => (
                  <li key={l.id} className="px-5 py-3">
                    <p className="truncate font-semibold">{l.subject || "(sin asunto)"}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {l.status === "FORWARDING_CONFIRMATION" ? `Confirmación de reenvío · código ${l.reason ?? "?"}` : l.reason} · {formatTimeEC(l.createdAt)}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

function Metric({ icon, label, value, hint, danger }: { icon: React.ReactNode; label: string; value: string; hint: string; danger?: boolean }) {
  return (
    <div className={cn("rounded-2xl border bg-card p-6", danger && "border-danger/40 bg-danger-soft")}>
      <p className={cn("flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground", danger && "text-danger")}>
        {icon} {label}
      </p>
      <p className="mt-2 font-mono text-4xl font-bold tabular">{value}</p>
      <p className="mt-1 text-sm text-muted-foreground">{hint}</p>
    </div>
  );
}
