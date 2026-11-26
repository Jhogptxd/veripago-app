import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { devGuard } from "@/lib/dev/guard";
import { serializePayment } from "@/lib/payments/serialize";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Estado del negocio para el panel del simulador (notificaciones y bitácora del webhook). */
export async function GET(req: Request) {
  const blocked = await devGuard();
  if (blocked) return blocked;
  const orgId = new URL(req.url).searchParams.get("organizationId");
  if (!orgId) return NextResponse.json({ error: "missing_org" }, { status: 400 });

  const [notifications, logs] = await Promise.all([
    prisma.bankNotification.findMany({
      where: { organizationId: orgId },
      include: { claimedByTerminal: { select: { name: true } } },
      orderBy: { receivedAt: "desc" },
      take: 15,
    }),
    prisma.inboundEmailLog.findMany({
      where: { organizationId: orgId },
      orderBy: { createdAt: "desc" },
      take: 10,
    }),
  ]);
  return NextResponse.json({ notifications: notifications.map(serializePayment), logs });
}
