import type { Metadata } from "next";
import Link from "next/link";
import { Check } from "lucide-react";
import { config } from "@/lib/env";
import { Logo } from "@/components/brand";
import { RegisterForm } from "./register-form";

export const metadata: Metadata = { title: "Registra tu negocio" };

export default function RegisterPage() {
  return (
    <main className="grid min-h-dvh lg:grid-cols-[1fr_1.15fr]">
      <section className="relative hidden overflow-hidden bg-ink p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="grid-paper absolute inset-0 opacity-40" />
        <Logo className="relative text-white" />
        <div className="relative max-w-md space-y-6">
          <p className="font-mono text-xs uppercase tracking-[0.2em] text-signal">Registro en 30 segundos</p>
          <h1 className="text-4xl font-extrabold leading-tight">Tu negocio protegido contra capturas falsas desde hoy.</h1>
          <ul className="space-y-3 text-white/80">
            {[
              "Dirección única para recibir las notificaciones de tu banco",
              "Tu primera caja lista para entrar con su PIN",
              "Cierres de turno directo a tu WhatsApp",
              "Nunca pedimos tus claves bancarias",
            ].map((t) => (
              <li key={t} className="flex gap-3">
                <Check className="mt-0.5 size-5 shrink-0 text-signal" /> {t}
              </li>
            ))}
          </ul>
        </div>
        <p className="relative font-mono text-xs text-white/40">DeUna! · Pichincha · Guayaquil · Produbanco</p>
      </section>

      <section className="flex items-center justify-center px-5 py-10">
        <div className="w-full max-w-lg space-y-6">
          <Logo className="lg:hidden" />
          <div>
            <h2 className="text-2xl font-extrabold tracking-tight">Crea la cuenta de tu negocio</h2>
            <p className="text-sm text-muted-foreground">
              ¿Ya tienes cuenta?{" "}
              <Link href="/login" className="font-semibold text-ok hover:underline">
                Entra a tu panel
              </Link>
            </p>
          </div>
          <RegisterForm inboundDomain={config.inboundDomain} />
        </div>
      </section>
    </main>
  );
}
