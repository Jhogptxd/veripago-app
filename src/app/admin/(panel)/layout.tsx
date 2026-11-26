import type { Metadata } from "next";
import Link from "next/link";
import { FlaskConical } from "lucide-react";
import { requireAdmin } from "@/lib/auth/session";
import { Logo } from "@/components/brand";
import { adminLogout } from "../actions";

export const metadata: Metadata = { title: "SuperAdmin", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const admin = await requireAdmin();
  return (
    <div className="min-h-dvh bg-muted/40">
      <header className="sticky top-0 z-30 border-b border-white/10 bg-ink text-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-4 px-5 py-3">
          <Logo href="/admin" className="text-white" />
          <span className="rounded-full bg-signal px-2.5 py-0.5 font-mono text-[11px] font-bold text-ink">SUPERADMIN</span>
          <div className="ml-auto flex items-center gap-3 text-sm">
            <Link href="/dev/simulator" className="inline-flex items-center gap-1.5 text-white/70 hover:text-white">
              <FlaskConical className="size-4" /> Simulador
            </Link>
            <span className="hidden text-white/50 sm:inline">{admin.email}</span>
            <form action={adminLogout}>
              <button className="rounded-lg border border-white/20 px-3 py-1.5 text-xs font-semibold hover:bg-white/10">Salir</button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-5 py-8">{children}</main>
    </div>
  );
}
