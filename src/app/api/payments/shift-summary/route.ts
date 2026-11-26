import { NextResponse } from "next/server";
import { getActiveTerminal } from "@/lib/auth/session";
import { computeShiftSummary } from "@/lib/payments/shift-summary";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Resumen del día de la caja autenticada. */
export async function GET() {
  const auth = await getActiveTerminal();
  if (!auth) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  return NextResponse.json(await computeShiftSummary(auth.session.orgId, auth.terminal));
}
