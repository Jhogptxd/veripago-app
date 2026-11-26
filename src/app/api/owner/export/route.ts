import { NextResponse } from "next/server";
import { getOwnerSession } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { decToNumber } from "@/lib/money";
import { BANK_LABEL, EC_OFFSET_MIN, startOfTodayEcuador } from "@/lib/format";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const STATUS: Record<string, string> = { AVAILABLE: "Por reclamar", CLAIMED: "Conciliado", FLAGGED: "Bloqueado" };
const RESULT: Record<string, string> = {
  ALREADY_CLAIMED: "Comprobante reutilizado",
  AMOUNT_MISMATCH: "Monto alterado",
  NOT_FOUND_IN_BANK: "No llegó al banco",
};

/** Fecha/hora en Ecuador: "2026-11-10 19:14:05". */
function ec(d: Date | null) {
  if (!d) return "";
  return new Date(d.getTime() + EC_OFFSET_MIN * 60_000).toISOString().replace("T", " ").slice(0, 19);
}

/** Excel en Ecuador usa ";" como separador de lista y "," como decimal. */
function cell(v: string | number | null | undefined) {
  if (v == null) return "";
  if (typeof v === "number") return v.toFixed(2).replace(".", ",");
  const s = String(v);
  // Evita inyección de fórmulas al abrir en Excel (=, +, -, @)
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return /[;"\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/**
 * CSV del día (Excel): transacciones bancarias recibidas/conciliadas + intentos de estafa.
 * GET /api/owner/export?date=YYYY-MM-DD (por defecto hoy, hora de Ecuador)
 */
export async function GET(req: Request) {
  const session = await getOwnerSession();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const org = await prisma.organization.findUnique({ where: { id: session.orgId } });
  if (!org) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const dateParam = new URL(req.url).searchParams.get("date");
  const from = /^\d{4}-\d{2}-\d{2}$/.test(dateParam ?? "")
    ? new Date(`${dateParam}T00:00:00-05:00`)
    : startOfTodayEcuador();
  const to = new Date(from.getTime() + 24 * 3600_000);
  const day = ec(from).slice(0, 10);

  const [notifications, frauds] = await Promise.all([
    prisma.bankNotification.findMany({
      where: {
        organizationId: org.id,
        OR: [{ receivedAt: { gte: from, lt: to } }, { claimedAt: { gte: from, lt: to } }],
      },
      include: { claimedByTerminal: { select: { name: true } } },
      orderBy: { receivedAt: "asc" },
    }),
    prisma.receiptScan.findMany({
      where: { organizationId: org.id, createdAt: { gte: from, lt: to }, result: { not: "VERIFIED" } },
      include: { terminal: { select: { name: true } } },
      orderBy: { createdAt: "asc" },
    }),
  ]);

  const header = ["Tipo", "Fecha y hora", "Banco / App", "Monto (USD)", "Referencia", "Ordenante", "Estado / Resultado", "Caja", "Hora de conciliación", "Detalle"];
  const rows: (string | number | null)[][] = [
    ...notifications.map((n) => [
      "Transacción bancaria",
      ec(n.receivedAt),
      BANK_LABEL[n.bankSource],
      decToNumber(n.amount),
      n.referenceNumber,
      n.senderName,
      STATUS[n.status],
      n.claimedByName ?? n.claimedByTerminal?.name ?? "",
      ec(n.claimedAt),
      `Parser: ${n.parserUsed}`,
    ]),
    ...frauds.map((s) => [
      "Intento de estafa",
      ec(s.createdAt),
      s.bankDetected ? BANK_LABEL[s.bankDetected] : "",
      s.extractedAmount ? decToNumber(s.extractedAmount) : null,
      s.extractedReference,
      s.extractedSenderName,
      RESULT[s.result] ?? s.result,
      s.terminalName ?? s.terminal.name,
      "",
      s.message + (s.tamperingSuspected ? " (señales de edición en la imagen)" : ""),
    ]),
  ];

  const csv = "\uFEFF" + [header, ...rows].map((r) => r.map(cell).join(";")).join("\r\n") + "\r\n";
  const slug = org.storeCode;
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="veripago-${slug}-${day}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
