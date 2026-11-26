import { NextResponse } from "next/server";
import * as z from "zod";
import { authenticateOwner } from "@/lib/auth/login";
import { setOwnerSession } from "@/lib/auth/session";
import { clientIp } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({ email: z.email(), password: z.string().min(1).max(200) });

/** Ingreso del dueño por API. 5 contraseñas fallidas/min por IP + correo → 429. */
export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid_body" }, { status: 400 });

  const auth = await authenticateOwner({ ...parsed.data, ip: clientIp(req.headers) });
  if (!auth.ok) {
    return NextResponse.json(
      { error: auth.error, message: auth.message, retryAfterSec: auth.retryAfterSec },
      { status: auth.status, headers: auth.retryAfterSec ? { "Retry-After": String(auth.retryAfterSec) } : undefined },
    );
  }
  await setOwnerSession(auth.org.id, auth.org.ownerEmail);
  return NextResponse.json({ ok: true, business: auth.org.name });
}
