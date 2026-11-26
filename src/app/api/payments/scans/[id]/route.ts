import { NextResponse } from "next/server";
import { getActiveTerminal } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { decToNumber } from "@/lib/money";
import { serializePayment } from "@/lib/payments/serialize";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const FALLBACK: Record<string, { severity: string; title: string }> = {
  VERIFIED: { severity: "success", title: "PAGO VERIFICADO" },
  ALREADY_CLAIMED: { severity: "danger", title: "¡COMPROBANTE YA USADO!" },
  AMOUNT_MISMATCH: { severity: "danger", title: "¡MONTO ALTERADO!" },
  NOT_FOUND_IN_BANK: { severity: "danger", title: "PAGO NO ENCONTRADO" },
};

/** Detalle de un escaneo para mostrar su pantalla de resultado en la caja (eventos en vivo). */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await getActiveTerminal();
  if (!auth) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { id } = await params;

  const scan = await prisma.receiptScan.findFirst({
    where: { id, organizationId: auth.session.orgId },
    include: { matchedNotification: { include: { claimedByTerminal: { select: { name: true } } } } },
  });
  if (!scan) return NextResponse.json({ error: "not_found" }, { status: 404 });

  const raw = (scan.rawExtraction ?? {}) as { tampering_reasons?: string[] };
  const fb = FALLBACK[scan.result];
  return NextResponse.json({
    scanId: scan.id,
    result: scan.result,
    severity: scan.severity ?? fb.severity,
    title: scan.title ?? fb.title,
    message: scan.message,
    source: scan.source,
    terminalId: scan.terminalId,
    payment: scan.matchedNotification ? serializePayment(scan.matchedNotification) : null,
    extractedAmount: scan.extractedAmount ? decToNumber(scan.extractedAmount) : null,
    tamperingReasons: Array.isArray(raw.tampering_reasons) ? raw.tampering_reasons : [],
  });
}
