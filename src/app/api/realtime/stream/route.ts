import { getActiveTerminal, getOwnerSession } from "@/lib/auth/session";
import { subscribe } from "@/lib/realtime/bus";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Server-Sent Events: empuja eventos de pagos a la caja y al dashboard.
 * En producción multi-instancia, el cliente además escucha Supabase Realtime.
 */
export async function GET(req: Request) {
  const terminal = await getActiveTerminal();
  const owner = terminal ? null : await getOwnerSession();
  const orgId = terminal?.session.orgId ?? owner?.orgId;
  if (!orgId) return new Response("unauthorized", { status: 401 });

  const encoder = new TextEncoder();
  let cleanup = () => {};

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (chunk: string) => {
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          cleanup();
        }
      };
      send(`retry: 3000\nevent: ready\ndata: {"orgId":"${orgId}"}\n\n`);
      const unsubscribe = subscribe(orgId, (env) => send(`event: payments\ndata: ${JSON.stringify(env)}\n\n`));
      const ping = setInterval(() => send(`: ping\n\n`), 20_000);
      cleanup = () => {
        clearInterval(ping);
        unsubscribe();
      };
      req.signal.addEventListener("abort", () => {
        cleanup();
        try {
          controller.close();
        } catch {}
      });
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
