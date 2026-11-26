import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getOwnerSession } from "@/lib/auth/session";
import { config } from "@/lib/env";
import { prisma } from "@/lib/prisma";
import { Logo } from "@/components/brand";
import { OwnerLoginForm } from "./forms";

export const metadata: Metadata = { title: "Ingreso del dueño" };

export default async function LoginPage() {
  const session = await getOwnerSession();
  if (session && (await prisma.organization.findUnique({ where: { id: session.orgId }, select: { id: true } }))) {
    redirect("/owner");
  }
  const demo = !config.supabaseConfigured;

  return (
    <main className="grid min-h-dvh lg:grid-cols-[1.1fr_1fr]">
      <section className="relative hidden overflow-hidden bg-ink p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="grid-paper absolute inset-0 opacity-40" />
        <Logo className="relative text-white" />
        <div className="relative max-w-md space-y-5">
          <p className="font-mono text-xs uppercase tracking-[0.2em] text-signal">Panel del dueño</p>
          <h1 className="text-4xl font-extrabold leading-tight">
            Tus cajeros confirman pagos.
            <br />
            <span className="text-white/60">Tu banca móvil se queda contigo.</span>
          </h1>
          <p className="text-white/70">
            VeriPago cruza los correos oficiales de tu banco con lo que el cliente muestra en caja. Sin compartir claves,
            sin mostrar tu saldo.
          </p>
        </div>
        <p className="relative font-mono text-xs text-white/40">DeUna! · Pichincha · Guayaquil · Produbanco</p>
      </section>

      <section className="flex items-center justify-center p-6">
        <div className="w-full max-w-sm space-y-6">
          <Logo className="lg:hidden" />
          <OwnerLoginForm defaultEmail={config.devSimulatorEnabled ? "demo@veripago.app" : undefined} />
          {demo && config.devSimulatorEnabled && (
            <div className="rounded-xl border border-dashed border-warn bg-warn-soft p-4 text-sm">
              <p className="font-semibold">Modo demo local (sin Supabase Auth)</p>
              <p className="mt-1 text-muted-foreground">
                Correo <code className="font-mono">demo@veripago.app</code> · contraseña{" "}
                <code className="font-mono">{process.env.NODE_ENV === "development" ? config.demoOwnerPassword : "DEMO_OWNER_PASSWORD"}</code>
              </p>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
