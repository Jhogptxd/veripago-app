import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { isValidStoreCode } from "@/lib/org";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Disponibilidad del código de tienda durante el registro. */
export async function GET(req: Request) {
  const code = (new URL(req.url).searchParams.get("code") ?? "").trim().toLowerCase();
  if (!isValidStoreCode(code)) return NextResponse.json({ available: false, reason: "invalid" });
  const taken = await prisma.organization.findUnique({ where: { storeCode: code }, select: { id: true } });
  return NextResponse.json({ available: !taken, reason: taken ? "taken" : null });
}
