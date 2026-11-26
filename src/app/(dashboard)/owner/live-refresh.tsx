"use client";

import { useRouter } from "next/navigation";
import { useRef } from "react";
import { useRealtime } from "@/hooks/use-realtime";
import { cn } from "@/lib/utils";

/** Refresca el dashboard del dueño cuando llega un pago o un escaneo. */
export function LiveRefresh({ orgId }: { orgId: string }) {
  const router = useRouter();
  const last = useRef(0);
  const status = useRealtime(
    orgId,
    (e) => {
      // polling silencioso cada 30 s; eventos reales refrescan al instante (con antirrebote)
      if (Date.now() - last.current < 800 && e) return;
      last.current = Date.now();
      router.refresh();
    },
    30_000,
  );
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
      <span className={cn("size-2 rounded-full", status === "live" ? "bg-ok animate-pulse" : "bg-warn")} />
      {status === "live" ? "En vivo" : "Sincronizando"}
    </span>
  );
}
