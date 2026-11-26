"use client";

import Link from "next/link";
import { useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  Copy,
  Loader2,
  PenLine,
  RotateCcw,
  ShieldAlert,
  Smartphone,
  Store,
  UserRound,
  Volume2,
} from "lucide-react";
import { Logo } from "@/components/brand";
import { BANK_LABEL, formatTimeEC, formatUSD } from "@/lib/format";
import { playAlarm, playChime, playSuccess, unlockAudio } from "@/lib/client/sound";
import { initVoices, paymentAnnouncement, speak } from "@/lib/client/voice";
import type { PaymentDTO } from "@/lib/payments/serialize";
import { cn } from "@/lib/utils";

type Overlay = { tone: "success" | "danger"; title: string; message: string; amount?: number; struck?: number } | null;
type Attack = "replay" | "edited";

const STEPS = [
  { n: 1, title: "Simular que un cliente te transfiere $15,00 por DeUna!", hint: "El banco envía su notificación oficial y aparece en tu caja con voz." },
  { n: 2, title: "Tu cajero confirma el pago en 1 toque", hint: "El pago queda bloqueado: nadie más puede volver a usarlo." },
  { n: 3, title: "Un estafador intenta volver a usar la captura o una editada", hint: "VeriPago cruza la captura con el banco y dispara la alarma." },
];

/** Recorrido guiado de 3 pasos sobre el motor real (negocio sandbox aislado). */
export function DemoExperience() {
  const [step, setStep] = useState(1); // paso disponible
  const [busy, setBusy] = useState<string | null>(null);
  const [payment, setPayment] = useState<PaymentDTO | null>(null);
  const [overlay, setOverlay] = useState<Overlay>(null);
  const [attack, setAttack] = useState<Attack | null>(null);
  const [fresh, setFresh] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function call(body: object) {
    const res = await fetch("/api/demo", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.message ?? "La demo no respondió. Intenta otra vez.");
    return data;
  }

  async function run(key: string, fn: () => Promise<void>) {
    unlockAudio();
    initVoices();
    setBusy(key);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const pay = () =>
    run("pay", async () => {
      const data = await call({ step: "pay", customerName: "María Fernanda Ruiz" });
      setPayment(data.payment);
      setFresh(true);
      setTimeout(() => setFresh(false), 4000);
      playChime();
      setTimeout(() => speak(paymentAnnouncement(data.payment.bankSource, data.payment.amount)), 450);
      setStep(2);
    });

  const claim = () =>
    run("claim", async () => {
      const data = await call({ step: "claim", notificationId: payment!.id });
      if (!data.ok) throw new Error(data.message);
      setPayment(data.payment);
      setOverlay({ tone: "success", title: "PAGO RECLAMADO", message: "Confirmado por el banco. Puedes entregar el pedido.", amount: data.payment.amount });
      playSuccess();
      setTimeout(() => speak("Pago verificado. Puedes entregar el pedido."), 300);
      setStep(3);
    });

  const scam = (kind: Attack) =>
    run(kind, async () => {
      setAttack(kind);
      const data = await call({ step: kind, notificationId: payment!.id });
      setOverlay({
        tone: "danger",
        title: data.title,
        message: data.message,
        amount: data.payment?.amount,
        struck: kind === "edited" ? data.extractedAmount : undefined,
      });
      playAlarm();
      setTimeout(() => speak(`Alerta. ${String(data.title).replace(/[¡!]/g, "")}. No entregues el producto.`), 300);
      setDone(true);
    });

  function restart() {
    setStep(1);
    setPayment(null);
    setOverlay(null);
    setAttack(null);
    setDone(false);
    setError(null);
  }

  return (
    <div className="min-h-dvh bg-background">
      <header className="border-b bg-ink text-white">
        <div className="mx-auto flex max-w-7xl items-center gap-4 px-5 py-3">
          <Logo className="text-white" />
          <span className="rounded-full bg-signal px-2.5 py-0.5 font-mono text-[11px] font-bold text-ink">DEMO EN VIVO</span>
          <Link href="/register" className="ml-auto rounded-lg bg-signal px-4 py-2 text-sm font-bold text-ink">
            Activar 7 días gratis
          </Link>
        </div>
      </header>

      <div className="mx-auto max-w-7xl space-y-6 px-5 py-6">
        <div className="text-center">
          <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">Así protege VeriPago tu caja</h1>
          <p className="mt-1 text-muted-foreground">
            Sigue los 3 pasos. Todo pasa por el motor real de VeriPago <Volume2 className="inline size-4" /> (sube el volumen).
          </p>
        </div>

        {/* Pasos guiados */}
        <ol className="grid gap-3 md:grid-cols-3">
          {STEPS.map((s) => {
            const state = step > s.n || (s.n === 3 && done) ? "done" : step === s.n ? "current" : "locked";
            return (
              <li key={s.n} className={cn("rounded-2xl border-2 p-4 transition", state === "current" && "border-signal bg-accent", state === "done" && "border-ok/40 bg-ok-soft", state === "locked" && "opacity-55")}>
                <p className="flex items-center gap-2 font-mono text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  {state === "done" ? <CheckCircle2 className="size-4 text-ok" /> : <span className="flex size-5 items-center justify-center rounded-full bg-ink text-[11px] text-white">{s.n}</span>}
                  Paso {s.n}
                </p>
                <p className="mt-1 font-bold leading-snug">{s.title}</p>
                <p className="mt-1 text-xs text-muted-foreground">{s.hint}</p>
                {s.n === 1 && (
                  <StepButton onClick={pay} disabled={step !== 1 || !!busy} busy={busy === "pay"}>
                    Simular transferencia de $15,00
                  </StepButton>
                )}
                {s.n === 2 && (
                  <StepButton onClick={claim} disabled={step !== 2 || !!busy} busy={busy === "claim"}>
                    Confirmar en 1 toque
                  </StepButton>
                )}
                {s.n === 3 && (
                  <div className="mt-3 grid gap-2 sm:grid-cols-2 md:grid-cols-1 lg:grid-cols-2">
                    <StepButton onClick={() => scam("replay")} disabled={step !== 3 || !!busy} busy={busy === "replay"} danger compact>
                      <Copy className="size-4" /> Misma captura
                    </StepButton>
                    <StepButton onClick={() => scam("edited")} disabled={step !== 3 || !!busy} busy={busy === "edited"} danger compact>
                      <PenLine className="size-4" /> Captura editada
                    </StepButton>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
        {error && <p className="rounded-xl bg-danger-soft px-4 py-3 text-center text-sm font-semibold text-danger">{error}</p>}

        {/* Pantalla dividida */}
        <div className="grid gap-6 lg:grid-cols-2">
          <Pane icon={<UserRound className="size-4" />} title="Lo que hace tu cliente">
            <CustomerPhone step={step} payment={payment} attack={attack} />
          </Pane>
          <Pane icon={<Store className="size-4" />} title="Lo que ve y escucha tu cajero en vivo" dark>
            <CashierScreen payment={payment} fresh={fresh} overlay={overlay} onDismiss={() => setOverlay(null)} />
          </Pane>
        </div>

        {done && (
          <div className="animate-arrive flex flex-col items-center gap-4 rounded-3xl bg-ink px-6 py-10 text-center text-white">
            <ShieldAlert className="size-10 text-signal" />
            <h2 className="max-w-2xl text-3xl font-extrabold tracking-tight">¿Listo para blindar tu negocio hoy? Activa tus 7 días gratis</h2>
            <p className="max-w-xl text-white/70">Sin tarjeta de crédito. Conecta el correo de tu banco en 5 minutos y tus cajas empiezan a validar pagos reales.</p>
            <div className="flex flex-wrap justify-center gap-3">
              <Link href="/register" className="inline-flex items-center gap-2 rounded-xl bg-signal px-6 py-3.5 text-lg font-extrabold text-ink">
                Activar mis 7 días gratis <ArrowRight className="size-5" />
              </Link>
              <button type="button" onClick={restart} className="inline-flex items-center gap-2 rounded-xl bg-white/10 px-5 py-3.5 font-bold">
                <RotateCcw className="size-4" /> Repetir demo
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function StepButton({ children, onClick, disabled, busy, danger, compact }: { children: React.ReactNode; onClick: () => void; disabled: boolean; busy: boolean; danger?: boolean; compact?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "mt-3 flex w-full items-center justify-center gap-2 rounded-xl font-extrabold transition active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40",
        compact ? "mt-0 h-11 text-sm" : "h-12",
        danger ? "bg-danger text-white" : "bg-ink text-white",
      )}
    >
      {busy && <Loader2 className="size-4 animate-spin" />}
      {children}
    </button>
  );
}

function Pane({ icon, title, dark, children }: { icon: React.ReactNode; title: string; dark?: boolean; children: React.ReactNode }) {
  return (
    <section className={cn("overflow-hidden rounded-3xl border", dark ? "bg-ink text-white" : "bg-muted/50")}>
      <p className={cn("flex items-center gap-2 border-b px-5 py-3 text-sm font-bold", dark ? "border-white/10" : "")}>
        {icon} {title}
      </p>
      <div className="flex min-h-[460px] items-center justify-center p-5">{children}</div>
    </section>
  );
}

function CustomerPhone({ step, payment, attack }: { step: number; payment: PaymentDTO | null; attack: Attack | null }) {
  const scammer = !!attack;
  const shownAmount = attack === "edited" ? 50 : (payment?.amount ?? 15);
  return (
    <div className="relative w-64 rounded-[2.2rem] border-8 border-ink bg-white p-4 text-ink shadow-xl">
      <div className="mx-auto mb-3 h-1.5 w-16 rounded-full bg-ink/20" />
      {scammer && (
        <p className="mb-2 rounded-lg bg-danger px-2 py-1 text-center text-[11px] font-bold text-white">
          {attack === "edited" ? "Estafador: captura con el monto editado" : "Estafador: muestra la MISMA captura en otra caja"}
        </p>
      )}
      {step === 1 && !payment ? (
        <div className="space-y-3 text-center">
          <div className="rounded-xl bg-[#5A2D82] px-3 py-4 text-white">
            <p className="text-lg font-black">Deuna!</p>
            <p className="text-xs opacity-80">Pagar a Tienda Demo</p>
          </div>
          <p className="text-xs text-gray-500">Monto</p>
          <p className="font-mono text-3xl font-bold">$15,00</p>
          <div className="flex h-10 items-center justify-center gap-2 rounded-xl bg-[#5A2D82] text-sm font-bold text-white">
            <Smartphone className="size-4" /> Pagar
          </div>
        </div>
      ) : (
        <div className="space-y-2 text-center">
          <div className="rounded-xl bg-[#5A2D82] px-3 py-3 text-white">
            <p className="font-black">Deuna!</p>
          </div>
          <CheckCircle2 className="mx-auto size-10 text-green-600" />
          <p className="font-bold">¡Pago exitoso!</p>
          <p
            className={cn(
              "font-mono text-3xl font-bold",
              attack === "edited" && "inline-block -rotate-1 bg-yellow-50 px-1 font-serif text-[2rem]",
            )}
          >
            {formatUSD(shownAmount)}
          </p>
          <dl className="space-y-1 text-left text-[11px]">
            <div className="flex justify-between"><dt className="text-gray-500">Para</dt><dd className="font-semibold">TIENDA DEMO</dd></div>
            <div className="flex justify-between"><dt className="text-gray-500">De</dt><dd className="font-semibold">{payment?.senderName ?? "—"}</dd></div>
            <div className="flex justify-between"><dt className="text-gray-500">Comprobante</dt><dd className="font-mono font-semibold">{payment?.referenceNumber ?? "—"}</dd></div>
          </dl>
        </div>
      )}
    </div>
  );
}

function CashierScreen({ payment, fresh, overlay, onDismiss }: { payment: PaymentDTO | null; fresh: boolean; overlay: Overlay; onDismiss: () => void }) {
  return (
    <div className="relative w-full max-w-md overflow-hidden rounded-3xl border border-white/10 bg-[#0d1424]">
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-3 text-xs">
        <span className="flex items-center gap-1.5 font-bold">
          <Store className="size-4 text-signal" /> Caja Demo — Tienda Demo
        </span>
        <span className="flex items-center gap-1.5 text-signal">
          <span className="size-1.5 animate-pulse rounded-full bg-signal" /> En vivo · <Volume2 className="size-3.5" /> Voz
        </span>
      </div>
      <div className="min-h-[380px] space-y-3 p-4">
        <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-white/50">Pagos por reclamar</p>
        {!payment ? (
          <div className="rounded-2xl border border-dashed border-white/15 px-4 py-12 text-center text-sm text-white/50">Esperando pagos del banco…</div>
        ) : (
          <div className={cn("flex items-center gap-3 rounded-2xl border border-white/10 bg-white/5 p-4", fresh && "animate-arrive border-signal/60", payment.status === "CLAIMED" && "opacity-60")}>
            <div className="min-w-0 flex-1">
              <p className="font-mono text-3xl font-bold">{formatUSD(payment.amount)}</p>
              <p className="truncate text-sm font-semibold">{payment.senderName}</p>
              <p className="text-[11px] text-white/50">
                {BANK_LABEL[payment.bankSource]} · {formatTimeEC(payment.receivedAt)} · Ref. …{payment.referenceNumber.slice(-5)}
              </p>
            </div>
            <span className={cn("rounded-xl px-3 py-2 text-xs font-bold", payment.status === "CLAIMED" ? "bg-ok/20 text-signal" : "bg-signal text-ink")}>
              {payment.status === "CLAIMED" ? "Reclamado" : "Reclamar"}
            </span>
          </div>
        )}
      </div>
      {overlay && (
        <button
          type="button"
          onClick={onDismiss}
          className={cn("absolute inset-0 flex flex-col items-center justify-center px-6 text-center", overlay.tone === "success" ? "bg-ok" : "animate-alarm bg-danger")}
        >
          {overlay.tone === "success" ? <CheckCircle2 className="size-20" /> : <ShieldAlert className="size-20" />}
          <p className="mt-3 text-3xl font-black">{overlay.title}</p>
          {overlay.struck != null && <p className="mt-2 font-mono text-2xl line-through opacity-80">{formatUSD(overlay.struck)}</p>}
          {overlay.amount != null && <p className="font-mono text-4xl font-bold">{formatUSD(overlay.amount)}</p>}
          <p className="mt-3 text-sm font-medium opacity-95">{overlay.message}</p>
          <span className="mt-4 text-xs underline opacity-80">Toca para cerrar</span>
        </button>
      )}
    </div>
  );
}
