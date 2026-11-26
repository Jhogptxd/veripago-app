"use client";

import { useEffect, useState } from "react";
import { Loader2, LogOut, MessageCircle, ShieldAlert, X } from "lucide-react";
import { formatDateTimeEC, formatTimeEC, formatUSD } from "@/lib/format";
import { buildShiftMessage, whatsappLink, type ShiftSummary } from "@/lib/shift";
import { cn } from "@/lib/utils";
import { closeShiftAndLogout } from "./actions";

/** Cierre de turno: desglose por origen del día y envío del resumen al dueño por WhatsApp. */
export function ShiftCloseModal({ onClose }: { onClose: () => void }) {
  const [summary, setSummary] = useState<ShiftSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [recordedId, setRecordedId] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/payments/shift-summary", { cache: "no-store" })
      .then(async (r) => (r.ok ? setSummary(await r.json()) : setError("No se pudo cargar el resumen")))
      .catch(() => setError("Sin conexión"));
  }, []);

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center" onClick={onClose}>
      <div
        className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-white/10 bg-card p-6 sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-signal">Cierre de turno</p>
            <h2 className="text-2xl font-extrabold">{summary?.terminalName ?? "Resumen del día"}</h2>
            {summary && (
              <p className="text-sm text-muted-foreground">
                {formatDateTimeEC(summary.from)} a {formatTimeEC(summary.to)}
              </p>
            )}
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 hover:bg-white/10" aria-label="Cerrar">
            <X className="size-5" />
          </button>
        </div>

        {!summary ? (
          <div className="flex justify-center py-12 text-muted-foreground">
            {error ? <p className="text-danger">{error}</p> : <Loader2 className="size-6 animate-spin" />}
          </div>
        ) : (
          <>
            <div className="mt-5 rounded-2xl bg-ok/15 p-5">
              <p className="text-xs font-semibold uppercase tracking-wider text-signal">Total validado por el banco</p>
              <p className="mt-1 font-mono text-5xl font-bold tabular">{formatUSD(summary.total)}</p>
              <p className="text-sm text-muted-foreground">
                {summary.count} {summary.count === 1 ? "transacción reclamada" : "transacciones reclamadas"} en esta caja hoy
              </p>
            </div>

            <table className="mt-5 w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wider text-muted-foreground">
                  <th className="pb-2 font-semibold">Origen</th>
                  <th className="pb-2 text-right font-semibold">Pagos</th>
                  <th className="pb-2 text-right font-semibold">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {summary.lines.map((l) => (
                  <tr key={l.bank} className={cn(l.count === 0 && "text-muted-foreground")}>
                    <td className="py-2.5 font-semibold">{l.label}</td>
                    <td className="py-2.5 text-right font-mono tabular">{l.count}</td>
                    <td className="py-2.5 text-right font-mono font-bold tabular">{formatUSD(l.total)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-white/15">
                  <td className="pt-3 font-extrabold">Total</td>
                  <td className="pt-3 text-right font-mono font-bold tabular">{summary.count}</td>
                  <td className="pt-3 text-right font-mono text-lg font-extrabold tabular">{formatUSD(summary.total)}</td>
                </tr>
              </tfoot>
            </table>

            <div
              className={cn(
                "mt-5 flex items-center gap-3 rounded-xl px-4 py-3 text-sm font-semibold",
                summary.fraudBlocked > 0 ? "bg-danger/15 text-danger" : "bg-white/5 text-muted-foreground",
              )}
            >
              <ShieldAlert className="size-5" />
              {summary.fraudBlocked > 0
                ? `${summary.fraudBlocked} intento(s) de estafa bloqueados en el turno`
                : "Sin intentos de estafa en el turno"}
            </div>

            <details className="mt-4 rounded-xl border border-white/10 px-4 py-3 text-sm">
              <summary className="cursor-pointer font-semibold text-muted-foreground">Vista previa del mensaje</summary>
              <pre className="mt-3 whitespace-pre-wrap font-sans text-xs leading-relaxed">{buildShiftMessage(summary)}</pre>
            </details>

            <a
              href={whatsappLink(summary)}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => {
                // Registra el cierre con el nombre exacto de la caja (no bloquea la apertura de WhatsApp)
                if (recordedId) return;
                fetch("/api/payments/shift-close", { method: "POST", keepalive: true })
                  .then((r) => r.json())
                  .then((d) => d.id && setRecordedId(d.id))
                  .catch(() => {});
              }}
              className="mt-5 flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-[#25D366] text-base font-extrabold text-[#0b2e17] transition hover:brightness-105"
            >
              <MessageCircle className="size-5" /> Enviar cierre al dueño por WhatsApp
            </a>
            {!summary.ownerWhatsapp && (
              <p className="mt-2 text-center text-xs text-muted-foreground">
                El dueño aún no registró su número: WhatsApp te pedirá elegir el contacto.
              </p>
            )}
            {recordedId && (
              <p className="mt-2 text-center text-xs font-semibold text-signal">✓ Cierre registrado en el panel del dueño</p>
            )}
            <form action={closeShiftAndLogout} className="mt-3">
              <input type="hidden" name="recordedId" value={recordedId ?? ""} />
              <button className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-white/10 font-bold hover:bg-white/15">
                <LogOut className="size-4" /> Cerrar caja y salir
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
