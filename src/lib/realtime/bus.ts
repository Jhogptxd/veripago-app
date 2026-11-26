import "server-only";
import { EventEmitter } from "node:events";
import { config } from "@/lib/env";

/**
 * Bus de eventos de pagos en tiempo real.
 *
 * - Local / un solo servidor: EventEmitter en memoria → SSE (/api/realtime/stream).
 * - Producción con Supabase: además se emite un Broadcast de Supabase Realtime
 *   en el canal `org:<orgId>` para que todas las cajas (en cualquier instancia
 *   serverless) se enteren al instante.
 *
 * Los eventos NO llevan datos sensibles: solo el tipo y el id. La caja vuelve a
 * pedir la lista con su sesión autenticada.
 */

export type ScanSource = "CAMERA" | "SIMULATOR" | "DIGITS" | "DEMO";

export type PaymentEvent =
  | { type: "payment.created"; id: string }
  | { type: "payment.claimed"; id: string }
  | { type: "payment.flagged"; id: string }
  | { type: "payment.released"; id: string }
  | { type: "scan.completed"; id: string; result: string; terminalId: string; source: ScanSource }
  | { type: "settings.updated" }
  | { type: "data.reset" };

type Envelope = { orgId: string; event: PaymentEvent; at: number };

const g = globalThis as unknown as { __vpBus?: EventEmitter };
const bus = (g.__vpBus ??= (() => {
  const e = new EventEmitter();
  e.setMaxListeners(500);
  return e;
})());

export function subscribe(orgId: string, fn: (env: Envelope) => void) {
  const handler = (env: Envelope) => {
    if (env.orgId === orgId) fn(env);
  };
  bus.on("event", handler);
  return () => bus.off("event", handler);
}

export async function publish(orgId: string, event: PaymentEvent) {
  const env: Envelope = { orgId, event, at: Date.now() };
  bus.emit("event", env);

  if (config.supabaseServiceConfigured) {
    try {
      await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/realtime/v1/api/broadcast`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: process.env.SUPABASE_SERVICE_ROLE_KEY!,
          Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
        },
        body: JSON.stringify({
          messages: [{ topic: `org:${orgId}`, event: "payments", payload: env }],
        }),
      });
    } catch (err) {
      console.warn("[realtime] Supabase broadcast falló:", err);
    }
  }
}
