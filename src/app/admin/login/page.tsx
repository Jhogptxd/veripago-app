import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getAdminSession } from "@/lib/auth/session";
import { config } from "@/lib/env";
import { Logo } from "@/components/brand";
import { AdminLoginForm } from "./form";

export const metadata: Metadata = { title: "SuperAdmin", robots: { index: false, follow: false } };

export default async function AdminLoginPage() {
  if (await getAdminSession()) redirect("/admin");
  const devDefaults = process.env.NODE_ENV !== "production" && !process.env.SUPERADMIN_PASSWORD;
  return (
    <main className="dark flex min-h-dvh items-center justify-center bg-background px-5 text-foreground">
      <div className="w-full max-w-sm space-y-6">
        <div className="space-y-2 text-center">
          <Logo className="text-white" />
          <p className="font-mono text-xs uppercase tracking-[0.25em] text-signal">Panel del fundador</p>
        </div>
        <AdminLoginForm defaultEmail={devDefaults ? config.superadminEmail ?? "" : ""} />
        {devDefaults && (
          <p className="rounded-xl border border-dashed border-warn/50 bg-warn/10 p-3 text-center font-mono text-xs text-warn">
            Desarrollo: {config.superadminEmail} · {config.superadminPassword}
            <br />
            En producción define SUPERADMIN_EMAIL y SUPERADMIN_PASSWORD.
          </p>
        )}
        {!config.superadminPassword && (
          <p className="text-center text-xs text-danger">Panel deshabilitado: faltan SUPERADMIN_EMAIL / SUPERADMIN_PASSWORD.</p>
        )}
      </div>
    </main>
  );
}
