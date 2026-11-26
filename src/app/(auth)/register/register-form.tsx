"use client";

import { useActionState, useEffect, useState } from "react";
import { Check, Loader2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { registerBusiness } from "../actions";

function slugify(text: string) {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 24)
    .replace(/-+$/g, "");
}

type Availability = "idle" | "checking" | "available" | "taken" | "invalid";

export function RegisterForm({ inboundDomain }: { inboundDomain: string }) {
  const [state, action, pending] = useActionState(registerBusiness, undefined);
  const [businessName, setBusinessName] = useState("");
  const [storeCode, setStoreCode] = useState("");
  const [codeTouched, setCodeTouched] = useState(false);
  const [availability, setAvailability] = useState<Availability>("idle");

  // El código de tienda se sugiere desde el nombre hasta que el dueño lo edite
  useEffect(() => {
    if (!codeTouched) setStoreCode(slugify(businessName));
  }, [businessName, codeTouched]);

  useEffect(() => {
    if (storeCode.length < 3) return setAvailability(storeCode ? "invalid" : "idle");
    setAvailability("checking");
    const t = setTimeout(async () => {
      try {
        const r = await fetch(`/api/register/store-code?code=${encodeURIComponent(storeCode)}`);
        const d = await r.json();
        setAvailability(d.available ? "available" : d.reason === "taken" ? "taken" : "invalid");
      } catch {
        setAvailability("idle");
      }
    }, 350);
    return () => clearTimeout(t);
  }, [storeCode]);

  const err = (field: string) => (state?.field === field ? state.error : null);
  // Remonta los campos no controlados con los valores devueltos tras un error
  const formKey = state ? JSON.stringify(state.values ?? {}) + (state.error ?? '') : '';

  return (
    <form action={action} className="space-y-5">
      <fieldset className="min-w-0 space-y-4 rounded-2xl border bg-card p-5">
        <legend className="px-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Tu negocio</legend>
        <Field label="Nombre del negocio" error={err("businessName")}>
          <input
            name="businessName"
            required
            value={businessName}
            onChange={(e) => setBusinessName(e.target.value)}
            placeholder="Ej: Farmacia San José"
            className={inputCls}
          />
        </Field>
        <Field label="Código de tienda (para que tus cajeros entren)" error={err("storeCode")}>
          <div className="relative">
            <input
              name="storeCode"
              required
              value={storeCode}
              onChange={(e) => {
                setCodeTouched(true);
                setStoreCode(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 24));
              }}
              placeholder="farmacia-san-jose"
              className={cn(inputCls, "pr-28 font-mono")}
            />
            <span
              className={cn(
                "absolute right-3 top-1/2 inline-flex -translate-y-1/2 items-center gap-1 text-xs font-semibold",
                availability === "available" && "text-ok",
                (availability === "taken" || availability === "invalid") && "text-danger",
                availability === "checking" && "text-muted-foreground",
              )}
            >
              {availability === "checking" && <Loader2 className="size-3.5 animate-spin" />}
              {availability === "available" && (
                <>
                  <Check className="size-3.5" /> Disponible
                </>
              )}
              {availability === "taken" && (
                <>
                  <X className="size-3.5" /> En uso
                </>
              )}
              {availability === "invalid" && "3–24 caracteres"}
            </span>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            Recibirás una dirección privada tipo{" "}
            <span className="font-mono text-foreground">{storeCode || "tu-codigo"}-xxxxxx@{inboundDomain}</span>
          </p>
        </Field>
      </fieldset>

      <fieldset className="min-w-0 space-y-4 rounded-2xl border bg-card p-5">
        <legend className="px-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Dueño</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Correo" error={err("email")}>
            <input key={`e${formKey}`} name="email" type="email" required autoComplete="email" defaultValue={state?.values?.email} placeholder="dueno@gmail.com" className={inputCls} />
          </Field>
          <Field label="WhatsApp" error={err("whatsapp")}>
            <input key={`w${formKey}`} defaultValue={state?.values?.whatsapp} name="whatsapp" required inputMode="tel" autoComplete="tel" placeholder="0991234567" className={cn(inputCls, "font-mono")} />
          </Field>
        </div>
        <Field label="Contraseña (mínimo 8 caracteres)" error={err("password")}>
          <input name="password" type="password" required minLength={8} autoComplete="new-password" className={inputCls} />
        </Field>
      </fieldset>

      <fieldset className="min-w-0 space-y-4 rounded-2xl border bg-card p-5">
        <legend className="px-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Tu primera caja</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nombre de la caja" error={err("terminalName")}>
            <input key={`t${formKey}`} name="terminalName" required defaultValue={state?.values?.terminalName || "Caja Principal"} className={inputCls} />
          </Field>
          <Field label="PIN de la caja (4–6 dígitos)" error={err("pin")}>
            <input
              name="pin"
              required
              inputMode="numeric"
              pattern="\d{4,6}"
              maxLength={6}
              placeholder="••••"
              className={cn(inputCls, "font-mono tracking-[0.3em]")}
            />
          </Field>
        </div>
      </fieldset>

      {state?.error && !state.field && <p className="text-sm font-medium text-danger">{state.error}</p>}
      <button
        type="submit"
        disabled={pending || availability === "taken"}
        className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-ink text-base font-bold text-white transition hover:bg-ink-2 disabled:opacity-60"
      >
        {pending && <Loader2 className="size-4 animate-spin" />} Crear mi negocio y entrar al panel
      </button>
      <p className="text-center text-xs text-muted-foreground">Al registrarte aceptas recibir notificaciones de tus cajas por WhatsApp.</p>
    </form>
  );
}

const inputCls = "h-11 w-full rounded-lg border bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring/50";

function Field({ label, error, children }: { label: string; error?: string | null; children: React.ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-sm font-medium">{label}</span>
      {children}
      {error && <span className="block text-xs font-medium text-danger">{error}</span>}
    </label>
  );
}
