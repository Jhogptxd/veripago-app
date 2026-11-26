"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Clock, Copy, Delete, Loader2, Minimize2, X } from "lucide-react";
import { QrDisplay } from "@/components/qr-display";
import { BANK_LABEL, formatUSD } from "@/lib/format";
import type { PaymentProfile } from "@/lib/payment-profile";
import type { PaymentDTO } from "@/lib/payments/serialize";
import { cn } from "@/lib/utils";

import { CHARGE_TTL_MS, formatCountdown, type ActiveCharge } from "@/lib/charge";

export { CHARGE_TTL_MS, findChargeMatch, formatCountdown, sameAmount, type ActiveCharge } from "@/lib/charge";

// ─── Paso 1: el cajero digita el monto (estilo cajero automático: 1-4-5-0 → $14,50) ───

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "00", "0", "del"];

export function ChargeKeypad({ onConfirm, onClose }: { onConfirm: (amount: number) => void; onClose: () => void }) {
  const [cents, setCents] = useState(0);

  function press(k: string) {
    if (k === "del") return setCents((c) => Math.floor(c / 10));
    setCents((c) => {
      const next = Number(`${c}${k}`);
      return next > 9_999_999 ? c : next; // máx. $99.999,99
    });
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) press(e.key);
      else if (e.key === "Backspace") press("del");
      else if (e.key === "Enter" && cents > 0) onConfirm(cents / 100);
      else if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [cents, onConfirm, onClose]);

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center" onClick={onClose}>
      <div className="w-full max-w-sm space-y-5 rounded-t-3xl border border-white/10 bg-card p-6 sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-signal">Cobrar monto exacto</p>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 hover:bg-white/10" aria-label="Cerrar">
            <X className="size-5" />
          </button>
        </div>
        <p className={cn("text-center font-mono text-6xl font-bold tabular", cents === 0 && "text-muted-foreground")}>{formatUSD(cents / 100)}</p>
        <div className="grid grid-cols-3 gap-2.5">
          {KEYS.map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => press(k)}
              className="flex h-14 items-center justify-center rounded-2xl bg-white/5 font-mono text-2xl font-semibold transition active:scale-95 active:bg-white/15"
              aria-label={k === "del" ? "Borrar" : k}
            >
              {k === "del" ? <Delete className="size-6" /> : k}
            </button>
          ))}
        </div>
        <button
          type="button"
          disabled={cents === 0}
          onClick={() => onConfirm(cents / 100)}
          className="h-14 w-full rounded-2xl bg-signal text-lg font-extrabold text-ink transition disabled:opacity-40"
        >
          Mostrar al cliente
        </button>
      </div>
    </div>
  );
}

// ─── Paso 2: tarjeta grande para el cliente ───

type ProfileResponse = PaymentProfile & { businessName: string };

export function ChargeCard({
  charge,
  now,
  match,
  claiming,
  onClaimMatch,
  onMinimize,
  onCancel,
  onExtend,
}: {
  charge: ActiveCharge;
  now: number;
  match: PaymentDTO | null;
  claiming: boolean;
  onClaimMatch: (p: PaymentDTO) => void;
  onMinimize: () => void;
  onCancel: () => void;
  onExtend: () => void;
}) {
  const [profile, setProfile] = useState<ProfileResponse | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    fetch("/api/payments/payment-profile", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then(setProfile)
      .catch(() => setProfile(null));
  }, []);

  const remaining = charge.expiresAt - now;
  const expired = remaining <= 0 && !match;
  const pct = Math.max(0, Math.min(100, (remaining / CHARGE_TTL_MS) * 100));
  const hasBank = !!profile?.accountNumber;

  return (
    <div className="fixed inset-0 z-40 overflow-y-auto bg-white text-ink">
      <div className="mx-auto flex min-h-dvh max-w-md flex-col px-5 pb-8 pt-5">
        <div className="flex items-center gap-2">
          <p className="min-w-0 flex-1 truncate text-sm font-bold">{profile?.businessName ?? "…"}</p>
          <button type="button" onClick={onMinimize} className="inline-flex items-center gap-1.5 rounded-lg bg-gray-100 px-3 py-2 text-xs font-bold" title="Seguir esperando el pago desde el monitor">
            <Minimize2 className="size-4" /> Minimizar
          </button>
          <button type="button" onClick={onCancel} className="rounded-lg bg-gray-100 p-2" aria-label="Cancelar cobro">
            <X className="size-4" />
          </button>
        </div>

        <p className="mt-6 text-center text-xs font-semibold uppercase tracking-[0.2em] text-gray-500">Total a pagar</p>
        <p className="text-center font-mono text-6xl font-bold tabular sm:text-7xl">{formatUSD(charge.amount)}</p>

        {match ? (
          <div className="mt-6 space-y-4 rounded-3xl bg-ok p-6 text-center text-white">
            <CheckCircle2 className="mx-auto size-14" />
            <p className="text-2xl font-black leading-tight">¡Coincidencia exacta con tu cobro activo!</p>
            <p className="text-sm opacity-90">
              {BANK_LABEL[match.bankSource]} · {match.senderName ?? "Ordenante no indicado"} · Ref. …{match.referenceNumber.slice(-5)}
            </p>
            <button
              type="button"
              onClick={() => onClaimMatch(match)}
              disabled={claiming}
              className="flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-white text-lg font-extrabold text-ok"
            >
              {claiming && <Loader2 className="size-5 animate-spin" />} Reclamar en 1 toque
            </button>
          </div>
        ) : (
          <>
            <QrDisplay image={profile?.qrImage ?? null} payload={profile?.qrPayload ?? null} className="mx-auto mt-5 w-full max-w-[18rem] border" />
            <p className="mt-2 text-center text-sm font-semibold text-gray-600">Escanea con DeUna! o transfiere a:</p>
            {hasBank ? (
              <dl className="mt-3 space-y-2 rounded-2xl bg-gray-50 p-4 text-sm">
                <Row k="Banco" v={profile?.bankName} />
                <Row k={profile?.accountType === "CORRIENTE" ? "Cuenta corriente" : "Cuenta de ahorros"} v={profile?.accountNumber} mono />
                <Row k="Titular" v={profile?.holderName} />
                <Row k="RUC / C.I." v={profile?.holderId} mono />
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(profile!.accountNumber!);
                      setCopied(true);
                      setTimeout(() => setCopied(false), 1500);
                    } catch {}
                  }}
                  className="mt-1 inline-flex items-center gap-1.5 text-xs font-bold text-ok"
                >
                  <Copy className="size-3.5" /> {copied ? "Número copiado" : "Copiar número de cuenta"}
                </button>
              </dl>
            ) : (
              profile && <p className="mt-3 rounded-2xl bg-amber-50 p-4 text-center text-sm text-amber-800">El dueño aún no configuró sus datos bancarios en el panel.</p>
            )}
          </>
        )}

        {!match && (
          <div className="mt-6 space-y-2">
            <div className="h-2 overflow-hidden rounded-full bg-gray-100">
              <div className={cn("h-full transition-[width] duration-1000 ease-linear", expired ? "bg-danger" : "bg-ok")} style={{ width: `${pct}%` }} />
            </div>
            {expired ? (
              <div className="flex items-center justify-between gap-3 text-sm">
                <span className="font-semibold text-danger">Tiempo agotado: el pago aún no llega al banco.</span>
                <button type="button" onClick={onExtend} className="shrink-0 rounded-lg bg-ink px-3 py-2 text-xs font-bold text-white">
                  +3 min
                </button>
              </div>
            ) : (
              <p className="flex items-center justify-center gap-2 text-sm text-gray-500">
                <Clock className="size-4" /> Esperando el pago del banco · {formatCountdown(remaining)}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function Row({ k, v, mono }: { k: string; v: string | null | undefined; mono?: boolean }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-gray-500">{k}</dt>
      <dd className={cn("text-right font-bold", mono && "font-mono")}>{v ?? "—"}</dd>
    </div>
  );
}
