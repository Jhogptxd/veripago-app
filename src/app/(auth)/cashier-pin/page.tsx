import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getActiveTerminal } from "@/lib/auth/session";
import { config } from "@/lib/env";
import { DEMO } from "@/lib/dev/seed-data";
import { Logo } from "@/components/brand";
import { PinForm } from "./pin-form";
import { InstallAppButton } from "@/components/install-app-button";

export const metadata: Metadata = { title: "Acceso de caja" };

export default async function CashierPinPage({ searchParams }: { searchParams: Promise<{ tienda?: string }> }) {
  // Se valida contra la BD (no solo la cookie): una terminal desactivada no debe entrar en bucle
  if (await getActiveTerminal()) redirect("/cashier");
  const { tienda } = await searchParams;
  const demo = config.devSimulatorEnabled;

  return (
    <main className="dark flex min-h-dvh flex-col items-center justify-center bg-background px-5 py-10 text-foreground">
      <div className="w-full max-w-xs space-y-8">
        <div className="flex flex-col items-center gap-3 text-center">
          <Logo className="text-white" />
          <p className="font-mono text-xs uppercase tracking-[0.2em] text-muted-foreground">Caja · Motorizado</p>
          <p className="text-sm text-muted-foreground">Tu PIN identifica automáticamente tu caja o motorizado.</p>
        </div>
        <PinForm urlStoreCode={tienda ?? null} fallbackStoreCode={demo ? DEMO.storeCode : ""} />
        <div className="flex justify-center">
          <InstallAppButton />
        </div>
        {demo && (
          <p className="text-center font-mono text-xs leading-relaxed text-muted-foreground">
            Demo: tienda <b>{DEMO.storeCode}</b>
            <br />
            {DEMO.terminals.map((t) => `${t.name} ${t.pin}`).join(" · ")}
          </p>
        )}
      </div>
    </main>
  );
}
