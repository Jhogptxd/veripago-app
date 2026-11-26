import { NextResponse } from "next/server";
import { getActiveTerminal } from "@/lib/auth/session";
import { subscriptionGuard } from "@/lib/subscription-server";
import { prisma } from "@/lib/prisma";
import { serializePayment } from "@/lib/payments/serialize";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Lista para el Monitor de Caja: pagos disponibles (24 h) + últimos reclamados (30 min). */
export async function GET() {
  const auth = await getActiveTerminal();
  if (!auth) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  // Negocio suspendido o con prueba/mes vencido → 402 (la caja muestra la pantalla de renovación)
  const unpaid = await subscriptionGuard(auth.session.orgId);
  if (unpaid) return unpaid;
  const orgId = auth.session.orgId;

  const [available, recentClaimed] = await Promise.all([
    prisma.bankNotification.findMany({
      where: { organizationId: orgId, status: "AVAILABLE", receivedAt: { gte: new Date(Date.now() - 24 * 3600_000) } },
      include: { claimedByTerminal: { select: { name: true } } },
      orderBy: { receivedAt: "desc" },
      take: 50,
    }),
    prisma.bankNotification.findMany({
      where: { organizationId: orgId, status: "CLAIMED", claimedAt: { gte: new Date(Date.now() - 30 * 60_000) } },
      include: { claimedByTerminal: { select: { name: true } } },
      orderBy: { claimedAt: "desc" },
      take: 8,
    }),
  ]);

  return NextResponse.json({
    available: available.map(serializePayment),
    recentClaimed: recentClaimed.map(serializePayment),
    serverTime: new Date().toISOString(),
  });
}
