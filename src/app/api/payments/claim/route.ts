import { NextResponse } from "next/server";
import * as z from "zod";
import { getActiveTerminal } from "@/lib/auth/session";
import { subscriptionGuard } from "@/lib/subscription-server";
import { claimPayment } from "@/lib/payments/claim";

export const runtime = "nodejs";

const Body = z.object({ notificationId: z.string().min(1).max(64) });

/** Marca un pago como USADO (CLAIMED) por la terminal autenticada. */
export async function POST(req: Request) {
  const auth = await getActiveTerminal();
  if (!auth) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  // Negocio suspendido o con prueba/mes vencido → 402 (la caja muestra la pantalla de renovación)
  const unpaid = await subscriptionGuard(auth.session.orgId);
  if (unpaid) return unpaid;

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid_body" }, { status: 400 });

  const result = await claimPayment(auth.session.orgId, auth.terminal, parsed.data.notificationId);
  if (result.ok) return NextResponse.json(result);
  return NextResponse.json(result, { status: result.code === "NOT_FOUND" ? 404 : 409 });
}
