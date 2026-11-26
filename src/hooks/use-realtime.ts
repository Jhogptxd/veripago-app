"use client";

import { useEffect, useRef, useState } from "react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

export type RealtimeEnvelope = {
  orgId: string;
  event: { type: string; id?: string; result?: string; terminalId?: string; source?: "CAMERA" | "SIMULATOR" };
  at: number;
};
export type RealtimeStatus = "connecting" | "live" | "polling";

/**
 * Suscripción a eventos de pagos de la organización:
 *  1. SSE (/api/realtime/stream) — local y servidores de larga vida.
 *  2. Supabase Realtime Broadcast (canal org:<id>) — producción serverless.
 *  3. Polling de seguridad cada `pollMs` por si ambos se caen.
 */
export function useRealtime(orgId: string, onEvent: (e: RealtimeEnvelope | null) => void, pollMs = 15_000) {
  const [status, setStatus] = useState<RealtimeStatus>("connecting");
  const cb = useRef(onEvent);
  cb.current = onEvent;

  useEffect(() => {
    let closed = false;
    const es = new EventSource("/api/realtime/stream");
    es.addEventListener("ready", () => setStatus("live"));
    es.addEventListener("payments", (msg) => {
      try {
        cb.current(JSON.parse((msg as MessageEvent).data));
      } catch {}
    });
    es.onerror = () => {
      if (!closed) setStatus("polling");
    };

    const supabase = getSupabaseBrowserClient();
    const channel = supabase
      ?.channel(`org:${orgId}`)
      .on("broadcast", { event: "payments" }, ({ payload }) => cb.current(payload as RealtimeEnvelope))
      .subscribe((s) => {
        if (s === "SUBSCRIBED") setStatus("live");
      });

    const poll = setInterval(() => cb.current(null), pollMs);
    // Al volver a la pestaña se resincroniza (máx. 1 vez cada 5 s, por si el navegador alterna visibilidad)
    let lastVisibleSync = 0;
    const onVisible = () => {
      if (document.visibilityState !== "visible" || Date.now() - lastVisibleSync < 5000) return;
      lastVisibleSync = Date.now();
      cb.current(null);
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      closed = true;
      es.close();
      if (channel) supabase?.removeChannel(channel);
      clearInterval(poll);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [orgId, pollMs]);

  return status;
}
