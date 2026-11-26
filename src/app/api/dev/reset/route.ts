import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { devGuard } from "@/lib/dev/guard";
import { seedDemo } from "@/lib/dev/seed-data";
import { publish } from "@/lib/realtime/bus";

export const runtime = "nodejs";

/** Reinicia el negocio demo a su estado inicial (seed). */
export async function POST() {
  const blocked = await devGuard();
  if (blocked) return blocked;
  const { org } = await seedDemo(prisma);
  await publish(org.id, { type: "data.reset" });
  return NextResponse.json({ ok: true, organizationId: org.id });
}
