"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Hash,
  Bike,
  Store,
  Sun,
  SunDim,
  Target,
  Timer,
  QrCode,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  History,
  ImageUp,
  Loader2,
  LogOut,
  Radio,
  ShieldAlert,
  TriangleAlert,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import { LogoMark } from "@/components/brand";
import { useRealtime, type RealtimeEnvelope } from "@/hooks/use-realtime";
import { BANK_LABEL, formatTimeEC, formatUSD, relativeMinutes } from "@/lib/format";
import { compressReceipt } from "@/lib/client/image";
import { DEMO_PNG_KEYWORD, readPngText } from "@/lib/demo-png";
import { useWakeLock, type WakeLockState } from "@/hooks/use-wake-lock";
import { InstallAppButton } from "@/components/install-app-button";
import { ActiveCharge, CHARGE_TTL_MS, ChargeCard, ChargeKeypad, findChargeMatch, formatCountdown, sameAmount } from "./charge";
import { playAlarm, playChime, playSuccess, playWarning, unlockAudio } from "@/lib/client/sound";
import { amountInWords, initVoices, isSpeechSupported, paymentAnnouncement, speak, voiceName } from "@/lib/client/voice";
import { cn } from "@/lib/utils";
import type { PaymentDTO } from "@/lib/payments/serialize";
import type { ReconcileOutcome } from "@/lib/matching/reconciler";
import { logoutTerminal } from "@/app/(auth)/actions";
import { ShiftCloseModal } from "./shift-close-modal";
import { DigitsLookup } from "./digits-lookup";

type Feed = { available: PaymentDTO[]; recentClaimed: PaymentDTO[] };
type ResultData = {
  severity: "success" | "warning" | "danger";
  title: string;
  message: string;
  payment: PaymentDTO | null;
  tamperingReasons?: string[];
  result?: string;
  extractedAmount?: number | null;
  live?: boolean; // llegó en vivo (simulador / otra pestaña), no por la cámara de esta caja
};
type Overlay = { kind: "scanning" } | ({ kind: "result" } & ResultData);

const VOICE_KEY = "vp_voice";

function readVoicePref(): boolean {
  try {
    return localStorage.getItem(VOICE_KEY) !== "off";
  } catch {
    return true;
  }
}

export function CashierMonitor({
  orgId,
  orgName,
  terminalId,
  terminalName,
  terminalKind,
}: {
  orgId: string;
  orgName: string;
  terminalId: string;
  terminalName: string;
  terminalKind: "CAJA" | "MOTORIZADO";
}) {
  const [feed, setFeed] = useState<Feed>({ available: [], recentClaimed: [] });
  const [loaded, setLoaded] = useState(false);
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  const [armed, setArmed] = useState<string | null>(null);
  const [claiming, setClaiming] = useState<string | null>(null);
  const [overlay, setOverlay] = useState<Overlay | null>(null);
  const [voiceOn, setVoiceOn] = useState(true);
  const [audioReady, setAudioReady] = useState(false);
  const [voiceLabel, setVoiceLabel] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [shiftOpen, setShiftOpen] = useState(false);
  const [digitsOpen, setDigitsOpen] = useState(false);
  const [charge, setCharge] = useState<ActiveCharge | null>(null);
  const [chargeView, setChargeView] = useState<"closed" | "keypad" | "card">("closed");
  const [now, setNow] = useState(() => Date.now());
  const wakeLock = useWakeLock();
  const [, setTick] = useState(0);
  const known = useRef<Set<string> | null>(null);
  const voiceRef = useRef(true);
  const cameraInput = useRef<HTMLInputElement>(null);
  const galleryInput = useRef<HTMLInputElement>(null);

  // Preferencia de voz persistida por dispositivo
  useEffect(() => {
    const pref = readVoicePref();
    setVoiceOn(pref);
    voiceRef.current = pref;
    initVoices();
    // Las voces del sistema cargan con retraso en algunos navegadores
    const t = setTimeout(() => setVoiceLabel(voiceName()), 600);
    return () => clearTimeout(t);
  }, []);

  function toggleVoice() {
    const next = !voiceOn;
    setVoiceOn(next);
    voiceRef.current = next;
    try {
      localStorage.setItem(VOICE_KEY, next ? "on" : "off");
    } catch {}
    unlockAudio();
    setAudioReady(true);
    if (next) {
      playChime();
      speak("Voz activada");
    } else if (isSpeechSupported()) {
      window.speechSynthesis.cancel();
    }
  }

  function testAudio() {
    unlockAudio();
    playChime();
    if (voiceRef.current) speak(`Caja lista. ${terminalName} te avisará en voz alta cada pago recibido.`);
    setAudioReady(true);
  }

  const load = useCallback(async () => {
    const res = await fetch("/api/payments/available", { cache: "no-store" });
    if (res.status === 401) {
      window.location.href = "/cashier-pin";
      return;
    }
    // 402: el dueño fue suspendido o venció su plan → la página muestra la pantalla de renovación
    if (res.status === 402) return window.location.reload();
    if (!res.ok) return;
    const data = (await res.json()) as Feed;
    const ids = new Set(data.available.map((p) => p.id));
    if (known.current) {
      const arrivals = data.available.filter((p) => !known.current!.has(p.id));
      if (arrivals.length) {
        if (voiceRef.current) {
          playChime();
          // Anuncia los 2 pagos más recientes (evita un discurso si llegan muchos juntos)
          const phrase = arrivals.slice(0, 2).map((p) => paymentAnnouncement(p.bankSource, p.amount)).join(". ");
          setTimeout(() => speak(phrase), 450);
        }
        setFresh(new Set(arrivals.map((p) => p.id)));
        setTimeout(() => setFresh(new Set()), 4000);
      }
    }
    known.current = ids;
    setFeed(data);
    setLoaded(true);
  }, []);

  useEffect(() => {
    void load();
    const t = setInterval(() => setTick((x) => x + 1), 30_000); // refresca "hace X min"
    return () => clearInterval(t);
  }, [load]);

  const showResult = useCallback((o: ResultData) => {
    setOverlay({ kind: "result", ...o });
    // Las alarmas de fraude suenan SIEMPRE (aunque la voz esté en silencio)
    if (o.severity === "success") {
      if (voiceRef.current) playSuccess();
    } else if (o.severity === "warning") playWarning();
    else playAlarm();
    if (voiceRef.current) {
      const spoken =
        o.severity === "success"
          ? `Pago verificado. ${o.payment ? paymentAnnouncement(o.payment.bankSource, o.payment.amount).replace("Pago recibido", "Recibido") : ""}`
          : o.severity === "warning"
            ? "Atención. Dinero aún no acreditado en el banco. No entregues el producto."
            : `Alerta. ${o.title.replace(/[¡!]/g, "")}. No entregues el producto.`;
      setTimeout(() => speak(spoken), 300);
    }
  }, []);

  // Escaneos hechos desde el simulador (u otra pestaña) para ESTA terminal → pantalla gigante en vivo
  const showScanById = useCallback(
    async (scanId: string) => {
      const res = await fetch(`/api/payments/scans/${scanId}`, { cache: "no-store" });
      if (!res.ok) return;
      const s = await res.json();
      showResult({ ...s, live: true });
    },
    [showResult],
  );

  const onRealtime = useCallback(
    (env: RealtimeEnvelope | null) => {
      void load();
      const e = env?.event;
      if (e?.type === "scan.completed" && e.source === "SIMULATOR" && e.terminalId === terminalId && e.id) {
        void showScanById(e.id);
      }
    },
    [load, showScanById, terminalId],
  );
  const status = useRealtime(orgId, onRealtime);

  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(null), 4000);
    return () => clearTimeout(t);
  }, [armed]);

  // ── Cobro activo: monto exacto esperado durante 3 minutos ──
  const chargeMatchRef = findChargeMatch(charge, feed.available);
  const chargeMatch = chargeMatchRef ? (feed.available.find((p) => p.id === chargeMatchRef.id) ?? null) : null;
  const lastMatchId = useRef<string | null>(null);

  useEffect(() => {
    if (!charge) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [charge]);

  // Cuando llega por SSE un pago con el monto exacto del cobro: aviso + tarjeta al frente
  useEffect(() => {
    if (!chargeMatch || chargeMatch.id === lastMatchId.current) return;
    lastMatchId.current = chargeMatch.id;
    playSuccess();
    if (voiceRef.current) setTimeout(() => speak("Coincidencia exacta con tu cobro activo. Toca reclamar."), 700);
    setChargeView("card");
  }, [chargeMatch]);

  function startCharge(amount: number) {
    unlockAudio();
    const t = Date.now();
    setCharge({ id: t, amount, createdAt: t, expiresAt: t + CHARGE_TTL_MS });
    setNow(t);
    lastMatchId.current = null;
    setChargeView("card");
    if (voiceRef.current) speak(`Cobro de ${amountInWords(amount)}`);
  }

  function cancelCharge() {
    setCharge(null);
    setChargeView("closed");
    lastMatchId.current = null;
  }

  async function claim(p: PaymentDTO, direct = false) {
    unlockAudio();
    // Un pago normal pide doble toque; la coincidencia exacta con el cobro activo se reclama en 1 toque
    if (!direct && armed !== p.id) return setArmed(p.id);
    setArmed(null);
    setClaiming(p.id);
    try {
      const res = await fetch("/api/payments/claim", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notificationId: p.id }),
      });
      if (res.status === 402) return window.location.reload();
      const data = await res.json();
      if (data.ok) {
        if (charge && sameAmount(p.amount, charge.amount)) cancelCharge();
        showResult({ severity: "success", title: "PAGO RECLAMADO", message: "Confirmado por el banco. Puedes entregar el pedido.", payment: data.payment });
      } else {
        showResult({ severity: "danger", title: "NO DISPONIBLE", message: data.message ?? "No se pudo reclamar", payment: data.payment });
      }
    } finally {
      setClaiming(null);
      void load();
    }
  }

  async function onPhoto(file: File | undefined) {
    setSheetOpen(false);
    if (!file) return;
    unlockAudio();
    setOverlay({ kind: "scanning" });
    try {
      // Comprobantes de PRUEBA del simulador: sus datos viajan aparte porque la compresión los borraría del PNG
      const demoPayload = file.type === "image/png" ? readPngText(new Uint8Array(await file.arrayBuffer()), DEMO_PNG_KEYWORD) : null;
      const compressed = await compressReceipt(file); // ≤ 1200 px y < 150 KB
      const form = new FormData();
      form.append("image", compressed.blob, compressed.type === "image/webp" ? "comprobante.webp" : "comprobante.jpg");
      if (demoPayload) form.append("demoPayload", demoPayload);
      const res = await fetch("/api/payments/verify-photo", { method: "POST", body: form });
      const data = await res.json();
      if (res.status === 402) return window.location.reload();
      if (!res.ok) {
        showResult({ severity: "warning", title: "NO SE PUDO VERIFICAR", message: data.message ?? "Intenta de nuevo", payment: null });
        return;
      }
      const o = data as ReconcileOutcome;
      showResult({
        severity: o.severity,
        title: o.title,
        message: o.message,
        payment: o.payment,
        tamperingReasons: o.tamperingReasons,
        result: o.result,
        extractedAmount: o.extractedAmount,
      });
    } catch {
      showResult({ severity: "warning", title: "SIN CONEXIÓN", message: "No se pudo contactar al servidor. Revisa tu internet.", payment: null });
    } finally {
      if (cameraInput.current) cameraInput.current.value = "";
      if (galleryInput.current) galleryInput.current.value = "";
      void load();
    }
  }

  const totalAvailable = feed.available.reduce((s, p) => s + p.amount, 0);
  const iconBtn = "rounded-lg p-2 text-muted-foreground hover:bg-white/5 hover:text-foreground";

  return (
    <div className="mx-auto flex min-h-dvh max-w-3xl flex-col">
      {/* Encabezado */}
      <header className="sticky top-0 z-20 flex items-center gap-2 border-b border-white/10 bg-background/90 px-4 py-3 backdrop-blur">
        <LogoMark />
        <div className="min-w-0 flex-1" title={`${terminalName} — ${orgName}`}>
          <p className="flex items-center gap-1.5 truncate text-sm font-bold leading-tight">
            {terminalKind === "MOTORIZADO" ? <Bike className="size-4 shrink-0 text-signal" /> : <Store className="size-4 shrink-0 text-signal" />}
            <span className="truncate">
              {terminalName} <span className="font-normal text-muted-foreground">— {orgName}</span>
            </span>
          </p>
          <p className="truncate text-[11px] text-muted-foreground">
            Los pagos que reclames quedan registrados a nombre de “{terminalName}”
          </p>
        </div>
        <ConnectionBadge status={status} />
        <WakeLockBadge state={wakeLock} />
        <InstallAppButton compact />
        <button
          type="button"
          onClick={toggleVoice}
          title="Voz y sonido de pagos nuevos (las alarmas de fraude siempre suenan)"
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold transition",
            voiceOn ? "bg-signal/15 text-signal" : "bg-white/10 text-muted-foreground",
          )}
        >
          {voiceOn ? <Volume2 className="size-4" /> : <VolumeX className="size-4" />}
          <span className="hidden sm:inline">{voiceOn ? "Voz activa" : "Silencio"}</span>
        </button>
        <button type="button" onClick={() => setShiftOpen(true)} className={iconBtn} aria-label="Cierre de turno" title="Cierre de turno">
          <ClipboardCheck className="size-5" />
        </button>
        <Link href="/cashier/history" className={iconBtn} aria-label="Historial del turno" title="Historial del turno">
          <History className="size-5" />
        </Link>
        <form action={logoutTerminal}>
          <button className={iconBtn} aria-label="Cerrar caja" title="Salir">
            <LogOut className="size-5" />
          </button>
        </form>
      </header>

      <main className="flex-1 space-y-6 px-4 pb-36 pt-5">
        {!audioReady && (
          <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-signal/40 bg-signal/10 p-4">
            <Volume2 className="size-6 shrink-0 text-signal" />
            <div className="min-w-0 flex-1">
              <p className="font-bold">Activa el parlante VeriPago</p>
              <p className="text-xs text-muted-foreground">
                El navegador necesita un toque para habilitar el audio. Escucharás cada pago en voz alta.
                {voiceLabel ? ` Voz: ${voiceLabel}.` : ""}
              </p>
            </div>
            <button type="button" onClick={testAudio} className="rounded-xl bg-signal px-4 py-2.5 text-sm font-extrabold text-ink">
              Probar sonido y voz
            </button>
          </div>
        )}

        {charge && chargeView !== "card" && (
          <div
            className={cn(
              "flex flex-wrap items-center gap-3 rounded-2xl border-2 p-4",
              chargeMatch ? "animate-arrive border-signal bg-signal/15" : now > charge.expiresAt ? "border-danger/50 bg-danger/10" : "border-warn/50 bg-warn/10",
            )}
          >
            <Timer className={cn("size-6 shrink-0", chargeMatch ? "text-signal" : "text-warn")} />
            <div className="min-w-0 flex-1">
              <p className="font-bold">
                {chargeMatch ? "¡Coincidencia exacta con tu cobro activo!" : `Cobro esperado por ${formatUSD(charge.amount)}`}
              </p>
              <p className="text-xs text-muted-foreground">
                {chargeMatch
                  ? `${formatUSD(chargeMatch.amount)} de ${chargeMatch.senderName ?? "cliente"} · ${BANK_LABEL[chargeMatch.bankSource]}`
                  : now > charge.expiresAt
                    ? "Tiempo agotado: el pago aún no llega"
                    : `Esperando el pago del banco · ${formatCountdown(charge.expiresAt - now)}`}
              </p>
            </div>
            {chargeMatch ? (
              <button type="button" onClick={() => claim(chargeMatch, true)} className="rounded-xl bg-signal px-4 py-2.5 text-sm font-extrabold text-ink">
                Reclamar en 1 toque
              </button>
            ) : (
              <button type="button" onClick={() => setChargeView("card")} className="rounded-xl bg-white/10 px-4 py-2.5 text-sm font-bold">
                Mostrar QR
              </button>
            )}
            <button type="button" onClick={cancelCharge} className="rounded-lg p-2 text-muted-foreground hover:bg-white/10" aria-label="Cancelar cobro">
              <X className="size-4" />
            </button>
          </div>
        )}

        <div className="flex items-end justify-between">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-muted-foreground">Pagos por reclamar</p>
            <p className="text-3xl font-extrabold tabular">
              {feed.available.length} <span className="text-base font-semibold text-muted-foreground">· {formatUSD(totalAvailable)}</span>
            </p>
          </div>
          <p className="text-right text-xs text-muted-foreground">
            Toca un pago para
            <br />
            reclamarlo
          </p>
        </div>

        {!loaded ? (
          <div className="flex justify-center py-16 text-muted-foreground">
            <Loader2 className="size-6 animate-spin" />
          </div>
        ) : feed.available.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-white/15 px-6 py-14 text-center">
            <Radio className="mx-auto size-8 text-signal" />
            <p className="mt-3 font-semibold">Esperando pagos del banco…</p>
            <p className="mt-1 text-sm text-muted-foreground">Aparecerán aquí al instante cuando llegue la notificación oficial.</p>
          </div>
        ) : (
          <ul className="space-y-3">
            {feed.available.map((p) => {
              const isMatch = chargeMatch?.id === p.id;
              return (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => claim(p, isMatch)}
                  disabled={claiming === p.id}
                  className={cn(
                    "group flex w-full items-center gap-4 rounded-2xl border border-white/10 bg-card p-4 text-left transition active:scale-[0.99]",
                    fresh.has(p.id) && "animate-arrive border-signal/60",
                    armed === p.id && "border-signal bg-signal/10 ring-2 ring-signal",
                    isMatch && "border-signal bg-signal/15 ring-2 ring-signal",
                  )}
                >
                  <div className="min-w-0 flex-1">
                    {isMatch && (
                      <p className="mb-1 inline-flex items-center gap-1.5 rounded-full bg-signal px-2.5 py-0.5 text-[11px] font-extrabold text-ink">
                        <Target className="size-3.5" /> Coincidencia exacta con tu cobro activo
                      </p>
                    )}
                    <p className="font-mono text-3xl font-bold tabular sm:text-4xl">{formatUSD(p.amount)}</p>
                    <p className="mt-1 truncate text-base font-semibold">{p.senderName ?? "Ordenante no indicado"}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {BANK_LABEL[p.bankSource]} · {formatTimeEC(p.receivedAt)} · {relativeMinutes(p.receivedAt)} · Ref. …{p.referenceNumber.slice(-5)}
                    </p>
                  </div>
                  <span
                    className={cn(
                      "shrink-0 rounded-xl px-4 py-3 text-sm font-bold transition",
                      armed === p.id || isMatch ? "bg-signal text-ink" : "bg-white/10 group-hover:bg-white/15",
                    )}
                  >
                    {claiming === p.id ? <Loader2 className="size-5 animate-spin" /> : isMatch ? "Reclamar (1 toque)" : armed === p.id ? "Confirmar" : "Reclamar"}
                  </span>
                </button>
              </li>
              );
            })}
          </ul>
        )}

        {feed.recentClaimed.length > 0 && (
          <section>
            <p className="mb-2 font-mono text-[11px] uppercase tracking-[0.2em] text-muted-foreground">Reclamados recientemente</p>
            <ul className="divide-y divide-white/5 rounded-2xl border border-white/5">
              {feed.recentClaimed.map((p) => (
                <li key={p.id} className="flex items-center gap-3 px-4 py-2.5 text-sm text-muted-foreground">
                  <CheckCircle2 className="size-4 text-ok" />
                  <span className="font-mono tabular text-foreground/80">{formatUSD(p.amount)}</span>
                  <span className="truncate">{p.senderName}</span>
                  <span className="ml-auto shrink-0 text-xs">
                    {p.claimedByName} · {p.claimedAt && formatTimeEC(p.claimedAt)}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>

      {/* Botón de escaneo */}
      <div className="fixed inset-x-0 bottom-0 z-20 bg-gradient-to-t from-background via-background to-transparent px-4 pb-5 pt-8">
        <div className="mx-auto max-w-3xl">
          <input ref={cameraInput} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => onPhoto(e.target.files?.[0])} />
          <input ref={galleryInput} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => onPhoto(e.target.files?.[0])} />
          <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)] gap-3">
            <button
              type="button"
              onClick={() => {
                unlockAudio();
                setChargeView(charge ? "card" : "keypad");
              }}
              className="flex h-16 items-center justify-center gap-2 rounded-2xl border border-white/15 bg-white/10 text-base font-extrabold transition active:scale-[0.98]"
            >
              <QrCode className="size-5 shrink-0" /> <span className="truncate">{charge ? "Ver cobro" : "Cobrar / QR"}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                unlockAudio();
                setSheetOpen(true);
              }}
              className="flex h-16 items-center justify-center gap-2 rounded-2xl bg-signal text-base font-extrabold text-ink shadow-[0_10px_40px_-10px_var(--signal)] transition active:scale-[0.98] sm:text-lg"
            >
              <Camera className="size-6 shrink-0" /> <span className="truncate">Escanear comprobante</span>
            </button>
          </div>
        </div>
      </div>

      {chargeView === "keypad" && <ChargeKeypad onConfirm={startCharge} onClose={() => setChargeView("closed")} />}
      {chargeView === "card" && charge && (
        <ChargeCard
          charge={charge}
          now={now}
          match={chargeMatch}
          claiming={!!chargeMatch && claiming === chargeMatch.id}
          onClaimMatch={(p) => claim(p, true)}
          onMinimize={() => setChargeView("closed")}
          onCancel={cancelCharge}
          onExtend={() => setCharge((c) => (c ? { ...c, expiresAt: Date.now() + CHARGE_TTL_MS } : c))}
        />
      )}

      {sheetOpen && (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/60 backdrop-blur-sm" onClick={() => setSheetOpen(false)}>
          <div className="w-full max-w-3xl space-y-3 rounded-t-3xl border-t border-white/10 bg-card p-5 pb-8" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <p className="font-bold">Verificar comprobante</p>
              <button type="button" onClick={() => setSheetOpen(false)} className="rounded-lg p-1.5 hover:bg-white/10" aria-label="Cerrar">
                <X className="size-5" />
              </button>
            </div>
            <button
              type="button"
              onClick={() => cameraInput.current?.click()}
              className="flex h-16 w-full items-center gap-4 rounded-2xl bg-signal px-5 text-left font-extrabold text-ink"
            >
              <Camera className="size-6" />
              <span>
                Tomar foto
                <span className="block text-xs font-semibold opacity-70">Celular del cliente o comprobante impreso</span>
              </span>
            </button>
            <button
              type="button"
              onClick={() => galleryInput.current?.click()}
              className="flex h-16 w-full items-center gap-4 rounded-2xl bg-white/10 px-5 text-left font-bold"
            >
              <ImageUp className="size-6" />
              <span>
                Subir captura
                <span className="block text-xs font-semibold text-muted-foreground">Recibida por WhatsApp o guardada en el equipo</span>
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                setSheetOpen(false);
                setDigitsOpen(true);
              }}
              className="flex h-16 w-full items-center gap-4 rounded-2xl bg-white/10 px-5 text-left font-bold"
            >
              <Hash className="size-6" />
              <span>
                Verificar por N° de comprobante
                <span className="block text-xs font-semibold text-muted-foreground">Sin cámara: digita los últimos 4–6 dígitos y el monto</span>
              </span>
            </button>
          </div>
        </div>
      )}

      {shiftOpen && <ShiftCloseModal onClose={() => setShiftOpen(false)} />}
      {digitsOpen && (
        <DigitsLookup
          onClose={() => setDigitsOpen(false)}
          onClaim={(p) => claim(p, true)}
          onResult={(o) => {
            setDigitsOpen(false);
            showResult({ severity: o.severity, title: o.title, message: o.message, payment: o.payment, result: o.result, extractedAmount: o.extractedAmount });
          }}
        />
      )}
      {overlay && <ResultOverlay overlay={overlay} onClose={() => setOverlay(null)} />}
    </div>
  );
}

function WakeLockBadge({ state }: { state: WakeLockState }) {
  if (state === "unsupported" || state === "denied") {
    return (
      <span
        title={
          state === "denied"
            ? "El navegador no dio permiso para mantener la pantalla encendida (ahorro de energía o navegador embebido). Se reintenta al tocar la pantalla."
            : "Este navegador no permite mantener la pantalla encendida. Ajusta el tiempo de suspensión del equipo."
        }
        className="hidden items-center gap-1 rounded-full bg-white/5 px-2.5 py-1 text-[11px] font-semibold text-muted-foreground lg:inline-flex"
      >
        <SunDim className="size-3.5" /> {state === "denied" ? "Pantalla sin bloqueo" : "Pantalla normal"}
      </span>
    );
  }
  const active = state === "active";
  return (
    <span
      title={active ? "La pantalla no se apagará mientras la caja esté abierta" : "Reactivando el bloqueo de pantalla…"}
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold",
        active ? "bg-amber-400/15 text-amber-300" : "bg-white/5 text-muted-foreground",
      )}
    >
      <Sun className="size-3.5" />
      <span className="hidden sm:inline">{active ? "Pantalla activa" : "Pantalla…"}</span>
    </span>
  );
}

function ConnectionBadge({ status }: { status: string }) {
  const live = status === "live";
  return (
    <span
      className={cn(
        "hidden items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold md:inline-flex",
        live ? "bg-ok/15 text-signal" : "bg-warn/15 text-warn",
      )}
    >
      {live ? <Wifi className="size-3.5" /> : <WifiOff className="size-3.5" />}
      {live ? "En vivo" : status === "connecting" ? "Conectando" : "Sincronizando"}
    </span>
  );
}

function ResultOverlay({ overlay, onClose }: { overlay: Overlay; onClose: () => void }) {
  if (overlay.kind === "scanning") {
    return (
      <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-5 bg-ink/95 text-white backdrop-blur">
        <Loader2 className="size-16 animate-spin text-signal" />
        <p className="text-xl font-bold">Verificando con el banco…</p>
        <p className="max-w-xs text-center text-sm text-white/60">Leyendo el comprobante y cruzándolo con las notificaciones oficiales.</p>
      </div>
    );
  }
  const { severity, title, message, payment, tamperingReasons, result, extractedAmount, live } = overlay;
  const Icon = severity === "success" ? CheckCircle2 : severity === "warning" ? TriangleAlert : ShieldAlert;
  const mismatch = result === "AMOUNT_MISMATCH" && extractedAmount != null && payment;
  return (
    <div
      role="alertdialog"
      aria-live="assertive"
      className={cn(
        "fixed inset-0 z-50 flex flex-col items-center justify-center overflow-y-auto px-6 py-10 text-center",
        severity === "success" && "bg-ok text-white",
        severity === "warning" && "bg-warn text-ink",
        severity === "danger" && "animate-alarm bg-danger text-white",
      )}
    >
      {live && (
        <span className="mb-4 rounded-full bg-black/20 px-3 py-1 font-mono text-[11px] font-bold uppercase tracking-widest">
          Escaneo recibido en vivo
        </span>
      )}
      <Icon className="size-24 sm:size-36" strokeWidth={2.2} />
      <h2 className="mt-6 text-4xl font-black tracking-tight sm:text-5xl">{title}</h2>
      {mismatch ? (
        <div className="mt-4 space-y-1">
          <p className="font-mono text-4xl font-bold tabular line-through decoration-4 opacity-80 sm:text-5xl">{formatUSD(extractedAmount)}</p>
          <p className="text-lg font-semibold">
            Monto real en el banco: <span className="font-mono text-2xl tabular">{formatUSD(payment.amount)}</span>
          </p>
        </div>
      ) : (
        payment && <p className="mt-4 font-mono text-5xl font-bold tabular sm:text-6xl">{formatUSD(payment.amount)}</p>
      )}
      <p className="mt-4 max-w-md text-lg font-medium opacity-95">{message}</p>
      {tamperingReasons && tamperingReasons.length > 0 && (
        <ul className="mt-4 max-w-md space-y-1 rounded-xl bg-black/15 px-4 py-3 text-left text-sm">
          {tamperingReasons.map((r) => (
            <li key={r}>• {r}</li>
          ))}
        </ul>
      )}
      <button type="button" onClick={onClose} className="mt-10 h-14 w-full max-w-xs shrink-0 rounded-2xl bg-black/20 text-lg font-bold transition hover:bg-black/30">
        Listo
      </button>
    </div>
  );
}
