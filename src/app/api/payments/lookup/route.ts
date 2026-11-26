import { NextResponse } from "next/server";
import * as z from "zod";
import { getActiveTerminal } from "@/lib/auth/session";
import { subscriptionGuard } from "@/lib/subscription-server";
import { lookupByDigits } from "@/lib/matching/lookup";
import { checkRateLimit, clientIp, RATE_RULES, registerFailure, tooManyRequests } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({
  digits: z.string().regex(/^\d{4,6}$/, "Digita los últimos 4 a 6 dígitos del comprobante"),
  amount: z.number().positive().max(100_000),
});

/** Verificar por N° de comprobante (últimos 4–6 dígitos + monto exacto). */
export async function POST(req: Request) {
  const auth = await getActiveTerminal();
  if (!auth) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const unpaid = await subscriptionGuard(auth.session.orgId);
  if (unpaid) return unpaid;

  // Anti-enumeración: 8 búsquedas sin resultado por minuto por caja + IP → 429
  const key = `digits:${auth.terminal.id}:${clientIp(req.headers)}`;
  const block = await checkRateLimit([key]);
  if (block.blocked) return tooManyRequests(block, "Demasiadas búsquedas sin resultado.");

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid", message: parsed.error.issues[0].message }, { status: 400 });
  }

  const outcome = await lookupByDigits({ orgId: auth.session.orgId, terminal: auth.terminal, ...parsed.data });
  if (outcome.kind === "RESULT" && outcome.result !== "ALREADY_CLAIMED") {
    const st = await registerFailure(key, RATE_RULES.digits);
    return NextResponse.json({ ...outcome, remainingAttempts: st.remaining });
  }
  return NextResponse.json(outcome);
}
