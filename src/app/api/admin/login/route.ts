import { NextResponse } from "next/server";
import * as z from "zod";
import { authenticateAdmin } from "@/lib/auth/login";
import { setAdminSession } from "@/lib/auth/session";
import { clientIp } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({ email: z.string().max(200), password: z.string().max(200) });

/** Ingreso del SuperAdmin por API. 5 fallos/min por IP → 429 (bloqueo de 15 min). */
export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid_body" }, { status: 400 });
  const auth = await authenticateAdmin({ ...parsed.data, ip: clientIp(req.headers) });
  if (!auth.ok) {
    return NextResponse.json(
      { error: auth.error, message: auth.message, retryAfterSec: auth.retryAfterSec },
      { status: auth.status, headers: auth.retryAfterSec ? { "Retry-After": String(auth.retryAfterSec) } : undefined },
    );
  }
  await setAdminSession(auth.email);
  return NextResponse.json({ ok: true });
}
