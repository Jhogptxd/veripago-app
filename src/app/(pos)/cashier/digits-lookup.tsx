"use client";

import { useEffect, useRef, useState } from "react";
import { CheckCircle2, Hash, Loader2, X } from "lucide-react";
import { BANK_LABEL, formatTimeEC, formatUSD } from "@/lib/format";
import type { PaymentDTO } from "@/lib/payments/serialize";
import type { ReconcileOutcome } from "@/lib/matching/reconciler";

type Props = {
  onClose: () => void;
  /** Coincidencia disponible → reclamar en 1 toque (usa el mismo flujo de la caja) */
  onClaim: (p: PaymentDTO) => Promise<void>;
  /** Fraude / no encontrado → pantalla gigante roja de la caja */
  onResult: (o: ReconcileOutcome) => void;
};

/** "Verificar por N° de comprobante": últimos 4–6 dígitos + monto exacto (para PCs sin cámara). */
export function DigitsLookup({ onClose, onClaim, onResult }: Props) {
  const [digits, setDigits] = useState("");
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [match, setMatch] = useState<PaymentDTO | null>(null);
  const digitsRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    digitsRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const amountNum = Number(amount.replace(",", "."));
  const valid = /^\d{4,6}$/.test(digits) && Number.isFinite(amountNum) && amountNum > 0;

  async function search(e: React.FormEvent) {
    e.preventDefault();
    if (!valid) return;
    setBusy(true);
    setError(null);
    setMatch(null);
    try {
      const res = await fetch("/api/payments/lookup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ digits, amount: Math.round(amountNum * 100) / 100 }),
      });
      if (res.status === 402) return window.location.reload();
      const data = await res.json();
      if (!res.ok) return setError(data.message ?? "No se pudo verificar");
      if (data.kind === "MATCH_AVAILABLE") return setMatch(data.payment);
      onResult(data as ReconcileOutcome);
    } catch {
      setError("Sin conexión. Revisa tu internet.");
    } finally {
      setBusy(false);
    }
  }

  const input = "h-14 w-full rounded-2xl border border-white/15 bg-white/5 px-4 text-center font-mono text-2xl font-bold tracking-widest outline-none focus:border-signal";
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center" onClick={onClose}>
      <div className="w-full max-w-sm space-y-5 rounded-t-3xl border border-white/10 bg-card p-6 sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <p className="flex items-center gap-2 font-bold">
            <Hash className="size-5 text-signal" /> Verificar por N° de comprobante
          </p>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 hover:bg-white/10" aria-label="Cerrar">
            <X className="size-5" />
          </button>
        </div>

        {match ? (
          <div className="space-y-4 text-center">
            <CheckCircle2 className="mx-auto size-14 text-signal" />
            <div>
              <p className="text-xl font-black">Pago encontrado en el banco</p>
              <p className="mt-1 font-mono text-4xl font-bold tabular">{formatUSD(match.amount)}</p>
              <p className="mt-1 text-sm text-muted-foreground">
                {match.senderName ?? "Ordenante no indicado"} · {BANK_LABEL[match.bankSource]} · {formatTimeEC(match.receivedAt)}
              </p>
              <p className="font-mono text-xs text-muted-foreground">Comprobante …{match.referenceNumber.slice(-6)}</p>
            </div>
            <button
              type="button"
              disabled={claiming}
              onClick={async () => {
                setClaiming(true);
                await onClaim(match);
                setClaiming(false);
                onClose();
              }}
              className="flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-signal text-lg font-extrabold text-ink"
            >
              {claiming && <Loader2 className="size-5 animate-spin" />} Reclamar en 1 toque
            </button>
            <button type="button" onClick={() => setMatch(null)} className="text-sm text-muted-foreground hover:underline">
              Buscar otro comprobante
            </button>
          </div>
        ) : (
          <form onSubmit={search} className="space-y-4">
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Últimos 4 a 6 dígitos del comprobante</span>
              <input
                ref={digitsRef}
                value={digits}
                onChange={(e) => setDigits(e.target.value.replace(/\D/g, "").slice(0, 6))}
                inputMode="numeric"
                autoComplete="off"
                placeholder="1048"
                className={input}
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Monto exacto</span>
              <input
                value={amount}
                onChange={(e) => setAmount(e.target.value.replace(/[^\d.,]/g, "").slice(0, 9))}
                inputMode="decimal"
                autoComplete="off"
                placeholder="14.50"
                className={input}
              />
            </label>
            {error && <p className="rounded-xl bg-danger/15 px-3 py-2 text-sm font-medium text-danger">{error}</p>}
            <button type="submit" disabled={!valid || busy} className="flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-signal text-lg font-extrabold text-ink disabled:opacity-40">
              {busy && <Loader2 className="size-5 animate-spin" />} Verificar con el banco
            </button>
            <p className="text-center text-xs text-muted-foreground">Pide al cliente que te muestre el N° de comprobante o transacción en su app.</p>
          </form>
        )}
      </div>
    </div>
  );
}
