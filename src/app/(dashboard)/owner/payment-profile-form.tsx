"use client";

import { useRef, useState } from "react";
import { CreditCard, ImageUp, Loader2, Trash2 } from "lucide-react";
import { QrDisplay } from "@/components/qr-display";
import { blobToDataUri, compressQr } from "@/lib/client/image";
import { EC_BANKS, isValidEcuadorId, type PaymentProfile } from "@/lib/payment-profile";
import { cn } from "@/lib/utils";

/** Ficha de cobro: datos bancarios + QR de DeUna que la caja muestra al cliente. */
export function PaymentProfileForm({ initial, businessName }: { initial: PaymentProfile; businessName: string }) {
  const [p, setP] = useState<PaymentProfile>(initial);
  const [qrMode, setQrMode] = useState<"image" | "payload">(initial.qrImage ? "image" : "payload");
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ ok?: string; error?: string } | null>(null);
  const [qrInfo, setQrInfo] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const set = <K extends keyof PaymentProfile>(k: K, v: PaymentProfile[K]) => setP((s) => ({ ...s, [k]: v }));
  const idInvalid = !!p.holderId && !isValidEcuadorId(p.holderId);

  async function onQrFile(file?: File) {
    if (!file) return;
    try {
      const blob = await compressQr(file);
      set("qrImage", await blobToDataUri(blob));
      setQrInfo(`${Math.round(blob.size / 1024)} KB · ${blob.type.replace("image/", "").toUpperCase()}`);
    } catch {
      setMsg({ error: "No se pudo leer la imagen del QR" });
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function save() {
    setSaving(true);
    setMsg(null);
    try {
      const body = { ...p, qrImage: qrMode === "image" ? p.qrImage : null, qrPayload: qrMode === "payload" ? p.qrPayload : null };
      const res = await fetch("/api/owner/payment-profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) return setMsg({ error: data.message ?? "No se pudo guardar" });
      setP(data);
      setMsg({ ok: "Ficha de cobro guardada. Ya la ven tus cajas en “Cobrar / Mostrar QR”." });
    } catch {
      setMsg({ error: "Sin conexión" });
    } finally {
      setSaving(false);
    }
  }

  const input = "h-10 w-full rounded-lg border bg-background px-3 text-sm";
  return (
    <section id="cobro" className="scroll-mt-24 space-y-4">
      <div>
        <h2 className="flex items-center gap-2 text-xl font-extrabold tracking-tight">
          <CreditCard className="size-5" /> Datos de cobro y QR de DeUna
        </h2>
        <p className="text-sm text-muted-foreground">
          Lo que tu cajero le muestra al cliente al tocar <b>Cobrar / Mostrar QR</b>. Son datos para recibir pagos: nunca tu clave ni tu saldo.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <div className="space-y-4 rounded-2xl border bg-card p-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="space-y-1.5 text-sm">
              <span className="font-medium">Banco principal</span>
              <select className={input} value={p.bankName ?? ""} onChange={(e) => set("bankName", e.target.value || null)}>
                <option value="">— Selecciona —</option>
                {EC_BANKS.map((b) => (
                  <option key={b}>{b}</option>
                ))}
              </select>
            </label>
            <label className="space-y-1.5 text-sm">
              <span className="font-medium">Tipo de cuenta</span>
              <select className={input} value={p.accountType ?? ""} onChange={(e) => set("accountType", (e.target.value || null) as PaymentProfile["accountType"])}>
                <option value="">— Selecciona —</option>
                <option value="AHORROS">Ahorros</option>
                <option value="CORRIENTE">Corriente</option>
              </select>
            </label>
            <label className="space-y-1.5 text-sm">
              <span className="font-medium">Número de cuenta</span>
              <input className={cn(input, "font-mono")} inputMode="numeric" value={p.accountNumber ?? ""} onChange={(e) => set("accountNumber", e.target.value.replace(/\D/g, "").slice(0, 20) || null)} placeholder="2201234567" />
            </label>
            <label className="space-y-1.5 text-sm">
              <span className="font-medium">RUC o cédula</span>
              <input
                className={cn(input, "font-mono", idInvalid && "border-danger")}
                inputMode="numeric"
                value={p.holderId ?? ""}
                onChange={(e) => set("holderId", e.target.value.replace(/\D/g, "").slice(0, 13) || null)}
                placeholder="1790012345001"
              />
              {idInvalid && <span className="text-xs text-danger">RUC (13 dígitos) o cédula (10) no válido</span>}
            </label>
            <label className="space-y-1.5 text-sm sm:col-span-2">
              <span className="font-medium">Nombre del titular</span>
              <input className={input} value={p.holderName ?? ""} onChange={(e) => set("holderName", e.target.value || null)} placeholder="Como aparece en el banco" />
            </label>
          </div>

          <div className="space-y-3 rounded-xl border bg-muted/40 p-4">
            <p className="text-sm font-semibold">QR de DeUna!</p>
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1 text-xs font-semibold">
              {(["image", "payload"] as const).map((m) => (
                <button key={m} type="button" onClick={() => setQrMode(m)} className={cn("rounded-md py-1.5", qrMode === m ? "bg-card shadow-sm" : "text-muted-foreground")}>
                  {m === "image" ? "Subir imagen del QR" : "Pegar código / enlace"}
                </button>
              ))}
            </div>
            {qrMode === "image" ? (
              <div className="flex flex-wrap items-center gap-3">
                <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => onQrFile(e.target.files?.[0])} />
                <button type="button" onClick={() => fileRef.current?.click()} className="inline-flex items-center gap-2 rounded-lg border bg-background px-3 py-2 text-sm font-semibold hover:bg-muted">
                  <ImageUp className="size-4" /> {p.qrImage ? "Cambiar imagen" : "Subir captura del QR"}
                </button>
                {p.qrImage && (
                  <button type="button" onClick={() => set("qrImage", null)} className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-danger">
                    <Trash2 className="size-3.5" /> Quitar
                  </button>
                )}
                {qrInfo && <span className="text-xs text-muted-foreground">Comprimida en el navegador: {qrInfo}</span>}
              </div>
            ) : (
              <textarea
                className="min-h-20 w-full rounded-lg border bg-background p-3 font-mono text-xs"
                value={p.qrPayload ?? ""}
                onChange={(e) => set("qrPayload", e.target.value || null)}
                placeholder="Pega aquí el contenido o enlace de tu QR de DeUna"
              />
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button type="button" onClick={save} disabled={saving || idInvalid} className="inline-flex h-10 items-center gap-2 rounded-lg bg-ink px-5 text-sm font-semibold text-white disabled:opacity-60">
              {saving && <Loader2 className="size-4 animate-spin" />} Guardar ficha de cobro
            </button>
            {msg?.ok && <span className="text-sm text-ok">{msg.ok}</span>}
            {msg?.error && <span className="text-sm text-danger">{msg.error}</span>}
          </div>
        </div>

        {/* Vista previa de lo que verá el cliente */}
        <div className="rounded-2xl border bg-white p-5 text-ink shadow-sm">
          <p className="text-center text-xs font-semibold uppercase tracking-wider text-gray-500">Vista previa para el cliente</p>
          <p className="mt-1 text-center font-bold">{businessName}</p>
          <p className="mt-2 text-center font-mono text-4xl font-bold tabular">$14,50</p>
          <QrDisplay image={qrMode === "image" ? p.qrImage : null} payload={qrMode === "payload" ? p.qrPayload : null} className="mx-auto mt-3 w-44" />
          <dl className="mt-4 space-y-1 text-sm">
            <Row k="Banco" v={p.bankName} />
            <Row k={`Cuenta ${p.accountType === "CORRIENTE" ? "corriente" : "de ahorros"}`} v={p.accountNumber} mono />
            <Row k="Titular" v={p.holderName} />
            <Row k="RUC / C.I." v={p.holderId} mono />
          </dl>
        </div>
      </div>
    </section>
  );
}

function Row({ k, v, mono }: { k: string; v: string | null; mono?: boolean }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-gray-500">{k}</dt>
      <dd className={cn("text-right font-semibold", mono && "font-mono")}>{v ?? "—"}</dd>
    </div>
  );
}
