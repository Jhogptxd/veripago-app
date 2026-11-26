import { NextResponse } from "next/server";
import * as z from "zod";
import { authenticateTerminal } from "@/lib/auth/login";
import { setTerminalSession } from "@/lib/auth/session";
import { clientIp } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({ storeCode: z.string().max(40), pin: z.string().max(10) });

/** Ingreso de caja/motorizado por API (apps, kioscos). 5 PIN fallidos/min por IP + tienda → 429. */
export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid_body" }, { status: 400 });

  const auth = await authenticateTerminal({ ...parsed.data, ip: clientIp(req.headers) });
  if (!auth.ok) {
    return NextResponse.json(
      { error: auth.error, message: auth.message, retryAfterSec: auth.retryAfterSec },
      { status: auth.status, headers: auth.retryAfterSec ? { "Retry-After": String(auth.retryAfterSec) } : undefined },
    );
  }
  await setTerminalSession(auth.org.id, auth.terminal.id);
  return NextResponse.json({ ok: true, terminal: { id: auth.terminal.id, name: auth.terminal.name, kind: auth.terminal.kind }, business: auth.org.name });
}
