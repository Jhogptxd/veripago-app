"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { CalendarPlus, CircleCheck, Loader2, Pause, Play, MessageCircle } from "lucide-react";
import { formatUSD } from "@/lib/format";
import { cn } from "@/lib/utils";

export type AdminOrgRow = {
  id: string;
  name: string;
  storeCode: string;
  ownerEmail: string;
  ownerWhatsapp: string | null;
  isSandbox: boolean;
  plan: string;
  storedStatus: string;
  status: string;
  blocked: boolean;
  statusDetail: string;
  monthlyPriceCents: number;
  terminals: number;
  payments: number;
  volume: number;
  frauds: number;
  lastActivity: string;
  createdAt: string;
};

const STATUS_UI: Record<string, { label: string; cls: string }> = {
  TRIAL_ACTIVE: { label: "Prueba", cls: "bg-sky-100 text-sky-800" },
  TRIAL_EXPIRED: { label: "Prueba vencida", cls: "bg-danger-soft text-danger" },
  ACTIVE: { label: "Activo", cls: "bg-ok-soft text-ok" },
  PAST_DUE: { label: "Pago pendiente", cls: "bg-warn-soft text-amber-700" },
  SUSPENDED: { label: "Suspendido", cls: "bg-danger-soft text-danger" },
};

const PLAN_OPTIONS = [
  { id: "EMPRENDE", label: "Emprende $9.99" },
  { id: "NEGOCIO", label: "Negocio $24.99" },
  { id: "CADENA", label: "Cadena $59.00" },
];

/** Fila de la tabla de negocios con las acciones de facturación del fundador. */
export function OrgActions({ row }: { row: AdminOrgRow }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(key: string, body: object) {
    setBusy(key);
    setError(null);
    try {
      const res = await fetch(`/api/admin/organizations/${row.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) setError((await res.json().catch(() => null))?.error ?? "Error");
      router.refresh();
    } finally {
      setBusy(null);
    }
  }

  const st = STATUS_UI[row.status] ?? { label: row.status, cls: "bg-muted" };
  const btn = "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition hover:bg-muted disabled:opacity-50";

  return (
    <tr className={cn("align-top", row.blocked && "bg-danger-soft/40", row.isSandbox && "opacity-70")}>
      <td className="px-5 py-4">
        <p className="font-bold">
          {row.name} {row.isSandbox && <span className="ml-1 rounded bg-muted px-1.5 py-0.5 text-[10px] font-semibold">SANDBOX /demo</span>}
        </p>
        <p className="font-mono text-xs text-muted-foreground">{row.storeCode}</p>
        <p className="text-xs text-muted-foreground">
          {row.ownerEmail}
          {row.ownerWhatsapp && (
            <a href={`https://wa.me/${row.ownerWhatsapp}`} target="_blank" rel="noopener noreferrer" className="ml-1.5 inline-flex items-center gap-0.5 text-ok hover:underline">
              <MessageCircle className="size-3" /> +{row.ownerWhatsapp}
            </a>
          )}
        </p>
        <p className="text-[11px] text-muted-foreground">Alta {row.createdAt}</p>
      </td>
      <td className="px-3 py-4">
        <span className={cn("inline-block rounded-full px-2.5 py-0.5 text-xs font-bold", st.cls)}>{st.label}</span>
        {row.statusDetail && <p className="mt-1 text-[11px] text-muted-foreground">{row.statusDetail}</p>}
        {row.blocked && <p className="mt-0.5 text-[11px] font-semibold text-danger">Caja bloqueada</p>}
      </td>
      <td className="px-3 py-4">
        <select
          aria-label={`Plan de ${row.name}`}
          value={row.plan === "TRIAL" ? "" : row.plan}
          disabled={!!busy}
          onChange={(e) => e.target.value && run("plan", { action: "set_plan", plan: e.target.value })}
          className="h-8 rounded-lg border bg-background px-2 text-xs font-semibold"
        >
          <option value="">Prueba (sin plan)</option>
          {PLAN_OPTIONS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>
        <p className="mt-1 font-mono text-[11px] text-muted-foreground">{row.monthlyPriceCents ? `${formatUSD(row.monthlyPriceCents / 100)}/mes` : "—"}</p>
      </td>
      <td className="px-3 py-4 text-right text-xs">
        <p className="font-mono font-bold tabular">{formatUSD(row.volume)}</p>
        <p className="text-muted-foreground">{row.payments} pagos · {row.terminals} cajas</p>
        <p className={cn(row.frauds > 0 ? "font-semibold text-danger" : "text-muted-foreground")}>{row.frauds} estafas bloqueadas</p>
        <p className="text-muted-foreground">Último: {row.lastActivity}</p>
      </td>
      <td className="px-5 py-4">
        <div className="flex flex-wrap gap-1.5">
          <button type="button" disabled={!!busy} onClick={() => run("month", { action: "activate_month" })} className={cn(btn, "border-ok/40 text-ok")}>
            {busy === "month" ? <Loader2 className="size-3.5 animate-spin" /> : <CircleCheck className="size-3.5" />} Activar mes pagado
          </button>
          <button type="button" disabled={!!busy} onClick={() => run("trial", { action: "extend_trial", days: 7 })} className={btn}>
            {busy === "trial" ? <Loader2 className="size-3.5 animate-spin" /> : <CalendarPlus className="size-3.5" />} +7 días prueba
          </button>
          {row.storedStatus === "SUSPENDED" ? (
            <button type="button" disabled={!!busy} onClick={() => run("toggle", { action: "reactivate" })} className={cn(btn, "border-ok text-ok")}>
              {busy === "toggle" ? <Loader2 className="size-3.5 animate-spin" /> : <Play className="size-3.5" />} Reactivar
            </button>
          ) : (
            <button type="button" disabled={!!busy} onClick={() => run("toggle", { action: "suspend" })} className={cn(btn, "hover:border-danger hover:text-danger")}>
              {busy === "toggle" ? <Loader2 className="size-3.5 animate-spin" /> : <Pause className="size-3.5" />} Suspender
            </button>
          )}
        </div>
        {error && <p className="mt-1 text-xs text-danger">{error}</p>}
      </td>
    </tr>
  );
}
