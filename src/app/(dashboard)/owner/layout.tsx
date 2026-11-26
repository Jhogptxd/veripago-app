import { requireOwner } from "@/lib/auth/session";
import { Logo } from "@/components/brand";
import { logoutOwner } from "@/app/(auth)/actions";
import { OwnerNav } from "./owner-nav";
import { LiveRefresh } from "./live-refresh";
import { SubscriptionBanner } from "./subscription-banner";

export const dynamic = "force-dynamic";

export default async function OwnerLayout({ children }: { children: React.ReactNode }) {
  const { org, session } = await requireOwner();
  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-30 border-b bg-background/85 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-5 py-3">
          <Logo href="/owner" />
          <OwnerNav />
          <div className="ml-auto flex items-center gap-3 text-sm">
            <LiveRefresh orgId={org.id} />
            <div className="hidden text-right leading-tight sm:block">
              <p className="font-semibold">{org.name}</p>
              <p className="text-xs text-muted-foreground">{session.email}</p>
            </div>
            <form action={logoutOwner}>
              <button className="rounded-lg border px-3 py-1.5 text-xs font-semibold hover:bg-muted">Salir</button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl space-y-6 px-5 py-8">
        <SubscriptionBanner orgId={org.id} />
        {children}
      </main>
    </div>
  );
}
