import { NextResponse } from "next/server";
import { getActiveTerminal } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { profileFromOrg } from "@/lib/payment-profile";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Ficha de cobro para la tarjeta "Cobrar / Mostrar QR" de la caja (datos públicos del negocio). */
export async function GET() {
  const auth = await getActiveTerminal();
  if (!auth) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const org = await prisma.organization.findUniqueOrThrow({ where: { id: auth.session.orgId } });
  return NextResponse.json({ businessName: org.name, ...profileFromOrg(org) });
}
