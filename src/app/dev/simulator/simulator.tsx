"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Building2, ExternalLink, KeyRound, Loader2, Mail, MonitorSmartphone, RefreshCw, RotateCcw, ScanLine, Send, ShieldAlert, Terminal } from "lucide-react";
import { useRouter } from "next/navigation";
import { ReceiptGenerator } from "./receipt-generator";
import { Logo } from "@/components/brand";
import { BANK_LABEL, formatTimeEC, formatUSD } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { PaymentDTO } from "@/lib/payments/serialize";
import type { ReceiptExtraction } from "@/lib/ai/receipt-ocr";
import type { SimulatedEmail } from "@/lib/dev/email-templates";

type Org = { id: string; name: string; alias: string; storeCode: string; terminals: { id: string; name: string; kind: string }[] };
type LogEntry = { id: number; at: number; kind: "email" | "scan" | "info"; title: string; status?: number; tone: "ok" | "warn" | "danger" | "info"; body: unknown };
type InboundLog = { id: string; subject: string; status: string; reason: string | null; createdAt: string; fromAddress: string };

const EMAIL_SCENARIOS = [
  { id: "deuna", label: "Pago DeUna!", hint: "Banco Pichincha · inmediato", color: "bg-[#5A2D82]" },
  { id: "pichincha_transfer", label: "Transferencia Pichincha", hint: "Acreditación directa", color: "bg-[#0F265C]" },
  { id: "guayaquil", label: "Banco Guayaquil", hint: "Tabla HTML con referencia BG", color: "bg-[#E6007E]" },
  { id: "produbanco", label: "Produbanco", hint: "Crédito a cuenta", color: "bg-[#00843D]" },
  { id: "pichincha_spi_pending", label: "SPI en proceso", hint: "Debe IGNORARSE", color: "bg-amber-600" },
  { id: "spoofed_sender", label: "Remitente falso", hint: "gmail.com fingiendo DeUna", color: "bg-red-700" },
] as const;

function ext(o: Partial<ReceiptExtraction>): ReceiptExtraction {
  return {
    is_bank_receipt: true,
    bank_detected: "DEUNA",
    amount: null,
    reference_number: null,
    sender_name: null,
    date_time_string: null,
    transfer_type: "DIRECT_OR_IMMEDIATE",
    visual_tampering_suspected: false,
    tampering_reasons: [],
    ...o,
  };
}

let seq = 0;

export function Simulator({ orgs, defaultOrgId, anthropicConfigured }: { orgs: Org[]; defaultOrgId: string | null; anthropicConfigured: boolean }) {
  const router = useRouter();
  const [orgId, setOrgId] = useState(defaultOrgId ?? orgs[0]?.id ?? "");
  const org = orgs.find((o) => o.id === orgId);
  const [terminalId, setTerminalId] = useState(org?.terminals[0]?.id ?? "");
  const [amount, setAmount] = useState("");
  const [senderName, setSenderName] = useState("");
  const [reference, setReference] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [lastEmail, setLastEmail] = useState<SimulatedEmail | null>(null);
  const [state, setState] = useState<{ notifications: PaymentDTO[]; logs: InboundLog[] }>({ notifications: [], logs: [] });

  // Al cambiar de negocio (o al refrescar la lista) se conserva la terminal si sigue existiendo
  useEffect(() => {
    setTerminalId((cur) => (org?.terminals.some((t) => t.id === cur) ? cur : (org?.terminals[0]?.id ?? "")));
  }, [org]);

  const refresh = useCallback(async () => {
    if (!orgId) return;
    const res = await fetch(`/api/dev/state?organizationId=${orgId}`, { cache: "no-store" });
    if (res.ok) setState(await res.json());
  }, [orgId]);

  useEffect(() => {
    void refresh();
    const t = setInterval(refresh, 4000);
    return () => clearInterval(t);
  }, [refresh]);

  const push = (e: Omit<LogEntry, "id" | "at">) => setLog((l) => [{ ...e, id: ++seq, at: Date.now() }, ...l].slice(0, 30));

  async function sendEmail(scenario: string, replay = false) {
    setBusy(scenario);
    try {
      const res = await fetch("/api/dev/simulate-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          organizationId: orgId,
          scenario: replay ? "replay" : scenario,
          email: replay ? lastEmail : undefined,
          amount: amount ? Number(amount) : undefined,
          senderName: senderName || undefined,
          reference: reference || undefined,
        }),
      });
      const data = await res.json();
      if (data.email && !replay) setLastEmail(data.email);
      const wb = data.webhook?.body ?? data;
      const st: string = wb?.status ?? "error";
      push({
        kind: "email",
        title: `${replay ? "Reenvío duplicado" : scenario === "gmail_forwarding" ? "Confirmación de Gmail" : EMAIL_SCENARIOS.find((s) => s.id === scenario)?.label} → webhook ${data.webhook?.status ?? res.status} · ${st}${data.webhook ? ` · ${data.webhook.latencyMs} ms` : ""}`,
        status: data.webhook?.status,
        tone: st === "created" || st === "forwarding_confirmation" ? "ok" : st === "duplicate" || st === "ignored" ? "warn" : "danger",
        body: { enviado: data.email ? { from: data.email.from, to: data.email.to, subject: data.email.subject } : undefined, respuesta: wb },
      });
    } finally {
      setBusy(null);
      void refresh();
    }
  }

  async function scan(label: string, extraction: ReceiptExtraction | null) {
    if (!extraction) {
      push({ kind: "info", title: `${label}: no hay un pago adecuado en la lista. Envía un correo primero.`, tone: "info", body: null });
      return;
    }
    if (!terminalId) return;
    setBusy(label);
    try {
      const res = await fetch("/api/dev/simulate-scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ terminalId, extraction }),
      });
      const data = await res.json();
      push({
        kind: "scan",
        title: `${label} → ${data.result ?? "error"} · ${data.title ?? ""}`,
        tone: data.severity === "success" ? "ok" : data.severity === "warning" ? "warn" : "danger",
        body: { extraccion_simulada: extraction, resultado: { result: data.result, matchStrategy: data.matchStrategy, message: data.message } },
      });
    } finally {
      setBusy(null);
      void refresh();
    }
  }

  async function reset() {
    setBusy("reset");
    await fetch("/api/dev/reset", { method: "POST" });
    setBusy(null);
    window.location.reload();
  }

  const available = state.notifications.filter((n) => n.status === "AVAILABLE");
  const claimed = state.notifications.filter((n) => n.status === "CLAIMED");
  const presets = useMemo(() => {
    const a = available[0];
    const c = claimed[0];
    const rand = String(Math.floor(10000000 + Math.random() * 89999999));
    return [
      {
        label: "Comprobante válido",
        desc: "Ref. + monto de un pago disponible → VERIFIED",
        tone: "ok",
        extraction: a ? ext({ bank_detected: a.bankSource as ReceiptExtraction["bank_detected"], amount: a.amount, reference_number: a.referenceNumber, sender_name: a.senderName }) : null,
      },
      {
        label: "Sin referencia (fallback)",
        desc: "Monto + nombre en ventana de 20 min → VERIFIED",
        tone: "ok",
        extraction: a ? ext({ amount: a.amount, reference_number: null, sender_name: a.senderName }) : null,
      },
      {
        label: "Reusar captura (replay)",
        desc: "Comprobante ya reclamado → ALREADY_CLAIMED",
        tone: "danger",
        extraction: c ? ext({ bank_detected: c.bankSource as ReceiptExtraction["bank_detected"], amount: c.amount, reference_number: c.referenceNumber, sender_name: c.senderName }) : null,
      },
      {
        label: "Monto alterado",
        desc: "Ref. real con monto ×2 → AMOUNT_MISMATCH",
        tone: "danger",
        extraction: a ? ext({ amount: Math.round(a.amount * 200) / 100, reference_number: a.referenceNumber, sender_name: a.senderName, visual_tampering_suspected: true, tampering_reasons: ["Tipografía del monto distinta al resto"] }) : null,
      },
      {
        label: "Captura falsa",
        desc: "Ref. y monto inexistentes → NOT_FOUND_IN_BANK",
        tone: "danger",
        extraction: ext({ amount: 33.33, reference_number: rand, sender_name: "PEDRO PICAPIEDRA" }),
      },
      {
        label: "SPI pendiente",
        desc: "Interbancaria no acreditada → alerta amarilla",
        tone: "warn",
        extraction: ext({ bank_detected: "JEP", amount: 60, reference_number: rand, sender_name: "LUISA MERA", transfer_type: "INTERBANK_SPI_PENDING" }),
      },
    ] as const;
  }, [available, claimed]);

  const storeCode = org?.storeCode ?? "";

  return (
    <div className="min-h-dvh bg-muted/40">
      <header className="border-b bg-ink text-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-4 px-5 py-4">
          <Logo className="text-white" />
          <span className="rounded-full bg-warn px-2.5 py-0.5 font-mono text-xs font-bold text-ink">DEV · SIMULADOR</span>
          <div className="ml-auto flex flex-wrap items-center gap-2 text-sm">
            <a href={`/cashier-pin?tienda=${storeCode}`} target="_blank" className="inline-flex items-center gap-1.5 rounded-lg bg-signal px-3 py-1.5 font-bold text-ink">
              Abrir caja <ExternalLink className="size-3.5" />
            </a>
            <a href="/owner" target="_blank" className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-1.5 font-semibold">
              Panel dueño <ExternalLink className="size-3.5" />
            </a>
            <button onClick={reset} disabled={!!busy} className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-1.5 font-semibold hover:bg-white/20">
              {busy === "reset" ? <Loader2 className="size-3.5 animate-spin" /> : <RotateCcw className="size-3.5" />} Reiniciar demo
            </button>
          </div>
        </div>
      </header>

      {/* Selector global: negocio + terminal destino de correos, ataques y escaneos */}
      <div className="sticky top-0 z-20 border-b bg-card/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-end gap-4 px-5 py-3">
          <label className="min-w-56 flex-1 space-y-1 text-sm">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
              <Building2 className="size-3.5" /> Negocio ({orgs.length})
            </span>
            <select value={orgId} onChange={(e) => setOrgId(e.target.value)} className="h-10 w-full rounded-lg border bg-background px-2 font-semibold">
              {orgs.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name} · {o.storeCode}
                </option>
              ))}
            </select>
          </label>
          <label className="min-w-56 flex-1 space-y-1 text-sm">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
              <MonitorSmartphone className="size-3.5" /> Caja / motorizado destino
            </span>
            <select value={terminalId} onChange={(e) => setTerminalId(e.target.value)} className="h-10 w-full rounded-lg border bg-background px-2 font-semibold" disabled={!org?.terminals.length}>
              {org?.terminals.length ? (
                org.terminals.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.kind === "MOTORIZADO" ? "🛵" : "🏪"} {t.name}
                  </option>
                ))
              ) : (
                <option>Sin terminales activas</option>
              )}
            </select>
          </label>
          <div className="min-w-0 flex-[1.4] space-y-1 text-xs">
            <p className="font-semibold text-muted-foreground">Alias de ingesta</p>
            <p className="truncate rounded-lg bg-muted px-3 py-2.5 font-mono">{org?.alias ?? "—"}</p>
          </div>
          <button
            type="button"
            onClick={() => router.refresh()}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg border px-3 text-sm font-semibold hover:bg-muted"
            title="Recargar la lista (por ejemplo, después de registrar un negocio en /register)"
          >
            <RefreshCw className="size-4" /> Actualizar
          </button>
        </div>
      </div>

      <div className="mx-auto grid max-w-7xl gap-6 px-5 py-6 xl:grid-cols-[1fr_1fr_1.1fr]">
        {/* Columna 1: correos */}
        <section className="space-y-4">
          <Card title="1 · Correo del banco → webhook" icon={<Mail className="size-4" />}>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <p className="col-span-2 rounded-lg bg-muted/60 px-3 py-2 text-xs">
                Destino: <b>{org?.name}</b> · <span className="font-mono">{org?.alias}</span>
              </p>
              <Input label="Monto (opcional)" value={amount} onChange={setAmount} placeholder="aleatorio" inputMode="decimal" />
              <Input label="Referencia (opcional)" value={reference} onChange={setReference} placeholder="aleatoria" />
              <div className="col-span-2">
                <Input label="Nombre del pagador (opcional)" value={senderName} onChange={setSenderName} placeholder="aleatorio" />
              </div>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2">
              {EMAIL_SCENARIOS.map((s) => (
                <button
                  key={s.id}
                  onClick={() => sendEmail(s.id)}
                  disabled={!!busy || !orgId}
                  className={cn("rounded-xl px-3 py-3 text-left text-white transition hover:brightness-110 active:scale-[0.98] disabled:opacity-50", s.color)}
                >
                  <span className="flex items-center gap-1.5 text-sm font-bold">
                    {busy === s.id ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-3.5" />} {s.label}
                  </span>
                  <span className="text-xs opacity-80">{s.hint}</span>
                </button>
              ))}
            </div>
            <button
              onClick={() => sendEmail("replay", true)}
              disabled={!lastEmail || !!busy}
              className="mt-2 w-full rounded-xl border-2 border-dashed px-3 py-2.5 text-sm font-semibold text-muted-foreground transition hover:border-foreground hover:text-foreground disabled:opacity-40"
            >
              Reenviar el último correo (duplicado → debe rechazarse)
            </button>
            <button
              onClick={() => sendEmail("gmail_forwarding")}
              disabled={!!busy || !orgId}
              className="mt-2 flex w-full items-center gap-3 rounded-xl border bg-background px-4 py-3 text-left transition hover:shadow-sm disabled:opacity-50"
            >
              {busy === "gmail_forwarding" ? <Loader2 className="size-5 animate-spin" /> : <KeyRound className="size-5 text-ok" />}
              <span>
                <span className="block text-sm font-bold">Simular correo de confirmación de Gmail</span>
                <span className="block text-xs text-muted-foreground">forwarding-noreply@google.com → código y enlace en el Panel del dueño</span>
              </span>
            </button>
          </Card>

          <Card title="Webhook real" icon={<Terminal className="size-4" />}>
            <p className="text-xs text-muted-foreground">El simulador hace un POST real (formato Postmark Inbound) a:</p>
            <pre className="mt-2 overflow-x-auto rounded-lg bg-ink p-3 font-mono text-[11px] leading-relaxed text-white/90">{`curl -X POST http://localhost:3000/api/webhooks/inbound-email \\
  -H "Content-Type: application/json" \\
  -H "x-veripago-secret: $INBOUND_EMAIL_WEBHOOK_SECRET" \\
  -d '{"From":"notificaciones@pichincha.com",
       "To":"${org?.alias ?? "alias"}",
       "Subject":"¡Recibiste un pago con Deuna!",
       "TextBody":"Recibiste un pago. Monto recibido: $9.99
Pagado por: ANA PEREZ
Número de transacción: 55501234"}'`}</pre>
          </Card>
        </section>

        {/* Columna 2: escaneos */}
        <section className="space-y-4">
          <Card title="2 · Escaneo de comprobante (motor de conciliación)" icon={<ScanLine className="size-4" />}>
            <p className="text-xs text-muted-foreground">
              Simula la salida de Claude Vision y ejecuta el MISMO reconciler que <code>/api/payments/verify-photo</code>.
              {anthropicConfigured ? " Para fotos reales usa el botón de cámara en la caja." : " ANTHROPIC_API_KEY no configurada: la cámara de la caja responderá 503 hasta que la agregues."}
            </p>

            <p className="mt-2 flex items-start gap-2 rounded-lg bg-accent px-3 py-2 text-xs text-accent-foreground">
              <MonitorSmartphone className="mt-0.5 size-4 shrink-0" />
              <span>
                El resultado se dispara <b>en vivo</b> en la caja abierta como <b>{org?.terminals.find((t) => t.id === terminalId)?.name}</b>: pantalla verde, roja o amarilla con alerta sonora y voz.
              </span>
            </p>
            <div className="mt-4 space-y-2">
              {presets.map((p) => (
                <button
                  key={p.label}
                  onClick={() => scan(p.label, p.extraction)}
                  disabled={!!busy}
                  className={cn(
                    "flex w-full items-center gap-3 rounded-xl border bg-card px-4 py-3 text-left transition hover:shadow-sm active:scale-[0.99] disabled:opacity-50",
                    !p.extraction && "opacity-50",
                  )}
                >
                  <span className={cn("size-2.5 shrink-0 rounded-full", p.tone === "ok" ? "bg-ok" : p.tone === "warn" ? "bg-warn" : "bg-danger")} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-bold">{p.label}</span>
                    <span className="block text-xs text-muted-foreground">{p.desc}</span>
                  </span>
                  {busy === p.label && <Loader2 className="size-4 animate-spin" />}
                </button>
              ))}
            </div>
          </Card>

          <Card title="Consola" icon={<ShieldAlert className="size-4" />}>
            {log.length === 0 ? (
              <p className="text-sm text-muted-foreground">Las respuestas del webhook y del motor aparecerán aquí.</p>
            ) : (
              <ul className="max-h-[520px] space-y-2 overflow-y-auto">
                {log.map((e) => (
                  <li key={e.id} className="rounded-lg border bg-background">
                    <details>
                      <summary className="flex cursor-pointer items-start gap-2 px-3 py-2 text-xs">
                        <span
                          className={cn(
                            "mt-1 size-2 shrink-0 rounded-full",
                            e.tone === "ok" ? "bg-ok" : e.tone === "warn" ? "bg-warn" : e.tone === "danger" ? "bg-danger" : "bg-muted-foreground",
                          )}
                        />
                        <span className="flex-1 font-semibold">{e.title}</span>
                        <span className="font-mono text-muted-foreground">{formatTimeEC(e.at)}</span>
                      </summary>
                      {e.body != null && (
                        <pre className="overflow-x-auto border-t bg-muted/50 p-3 font-mono text-[11px]">{JSON.stringify(e.body, null, 2)}</pre>
                      )}
                    </details>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </section>

        {/* Columna 3: estado */}
        <section className="space-y-4">
          <Card title={`BankNotification · ${org?.name ?? ""}`}>
            <ul className="divide-y text-sm">
              {state.notifications.map((n) => (
                <li key={n.id} className="flex items-center gap-3 py-2">
                  <span className="w-20 shrink-0 font-mono font-bold tabular">{formatUSD(n.amount)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{n.senderName ?? "—"}</span>
                    <span className="block truncate font-mono text-[11px] text-muted-foreground">
                      {BANK_LABEL[n.bankSource]} · {n.referenceNumber} · {formatTimeEC(n.receivedAt)}
                    </span>
                  </span>
                  <span
                    className={cn(
                      "shrink-0 rounded-full px-2 py-0.5 font-mono text-[10px] font-bold",
                      n.status === "AVAILABLE" && "bg-ok-soft text-ok",
                      n.status === "CLAIMED" && "bg-muted text-muted-foreground",
                      n.status === "FLAGGED" && "bg-danger-soft text-danger",
                    )}
                  >
                    {n.status}
                    {n.claimedByName ? ` · ${n.claimedByName}` : ""}
                  </span>
                </li>
              ))}
              {state.notifications.length === 0 && <li className="py-6 text-center text-muted-foreground">Vacío</li>}
            </ul>
          </Card>
          <Card title="InboundEmailLog (bitácora del webhook)">
            <ul className="divide-y text-xs">
              {state.logs.map((l) => (
                <li key={l.id} className="py-2">
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] font-bold">{l.status}</span>
                    <span className="truncate font-medium">{l.subject}</span>
                  </div>
                  <p className="mt-0.5 truncate text-muted-foreground">
                    {l.fromAddress} {l.reason ? `· ${l.reason}` : ""}
                  </p>
                </li>
              ))}
              {state.logs.length === 0 && <li className="py-6 text-center text-muted-foreground">Sin correos todavía</li>}
            </ul>
          </Card>
          <p className="text-xs text-muted-foreground">
            Tip: abre <Link href={`/cashier-pin?tienda=${storeCode}`} className="underline">la caja</Link> (PIN 1234) en otra ventana junto a esta y envía un pago DeUna: aparecerá en vivo.
          </p>
        </section>

        <div className="xl:col-span-3">
          <ReceiptGenerator notifications={state.notifications} orgName={org?.name ?? ""} storeCode={storeCode} />
        </div>
      </div>
    </div>
  );
}

function Card({ title, icon, children }: { title: string; icon?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl border bg-card p-5">
      <h2 className="mb-3 flex items-center gap-2 text-sm font-bold">
        {icon}
        {title}
      </h2>
      {children}
    </div>
  );
}

function Input({
  label,
  value,
  onChange,
  ...props
}: { label: string; value: string; onChange: (v: string) => void } & Omit<React.ComponentProps<"input">, "onChange" | "value">) {
  return (
    <label className="block space-y-1">
      <span className="text-xs font-semibold text-muted-foreground">{label}</span>
      <input value={value} onChange={(e) => onChange(e.target.value)} className="h-9 w-full rounded-lg border bg-background px-2.5 text-sm" {...props} />
    </label>
  );
}
