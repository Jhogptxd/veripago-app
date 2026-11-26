import { NextResponse } from "next/server";
import { getActiveTerminal } from "@/lib/auth/session";
import { recordShiftClose } from "@/lib/payments/shift-summary";
import { publish } from "@/lib/realtime/bus";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Registra el cierre de turno enviado al dueño por WhatsApp. */
export async function POST() {
  const auth = await getActiveTerminal();
  if (!auth) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { id, summary } = await recordShiftClose(auth.session.orgId, auth.terminal, "WHATSAPP");
  await publish(auth.session.orgId, { type: "settings.updated" });
  return NextResponse.json({ id, summary });
}
