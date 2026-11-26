import "server-only";
import { prisma } from "@/lib/prisma";
import { decToNumber, toDecimal } from "@/lib/money";
import { startOfTodayEcuador } from "@/lib/format";
import { bankLabel, SHIFT_BANKS, type ShiftSummary } from "@/lib/shift";

/** Resumen del día de una caja: pagos reclamados por origen, total e intentos de fraude. */
export async function computeShiftSummary(orgId: string, terminal: { id: string; name: string }): Promise<ShiftSummary> {
  const from = startOfTodayEcuador();
  const [org, claimed, fraudBlocked] = await Promise.all([
    prisma.organization.findUniqueOrThrow({ where: { id: orgId }, select: { name: true, ownerWhatsapp: true } }),
    prisma.bankNotification.groupBy({
      by: ["bankSource"],
      where: { organizationId: orgId, claimedByTerminalId: terminal.id, status: "CLAIMED", claimedAt: { gte: from } },
      _count: true,
      _sum: { amount: true },
    }),
    prisma.receiptScan.count({
      where: { terminalId: terminal.id, createdAt: { gte: from }, result: { not: "VERIFIED" } },
    }),
  ]);

  const byBank = new Map(claimed.map((g) => [g.bankSource as string, { count: g._count, total: decToNumber(g._sum.amount) }]));
  const banks = [...SHIFT_BANKS, ...[...byBank.keys()].filter((b) => !(SHIFT_BANKS as readonly string[]).includes(b))];
  const lines = banks.map((bank) => ({
    bank,
    label: bankLabel(bank),
    count: byBank.get(bank)?.count ?? 0,
    total: Math.round((byBank.get(bank)?.total ?? 0) * 100) / 100,
  }));

  return {
    orgName: org.name,
    terminalName: terminal.name,
    from: from.toISOString(),
    to: new Date().toISOString(),
    lines,
    count: lines.reduce((s, l) => s + l.count, 0),
    total: Math.round(lines.reduce((s, l) => s + l.total, 0) * 100) / 100,
    fraudBlocked,
    ownerWhatsapp: org.ownerWhatsapp,
  };
}

/** Registra el cierre de turno con el nombre exacto de la caja/motorizado. */
export async function recordShiftClose(orgId: string, terminal: { id: string; name: string }, channel: "WHATSAPP" | "LOGOUT") {
  const s = await computeShiftSummary(orgId, terminal);
  const record = await prisma.shiftClose.create({
    data: {
      organizationId: orgId,
      terminalId: terminal.id,
      terminalName: terminal.name,
      periodStart: new Date(s.from),
      periodEnd: new Date(s.to),
      paymentsCount: s.count,
      totalAmount: toDecimal(s.total),
      fraudBlocked: s.fraudBlocked,
      breakdown: s.lines,
      channel,
    },
  });
  return { id: record.id, summary: s };
}
