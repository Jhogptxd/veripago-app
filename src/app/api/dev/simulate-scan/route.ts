import { NextResponse } from "next/server";
import * as z from "zod";
import { prisma } from "@/lib/prisma";
import { devGuard } from "@/lib/dev/guard";
import { ReceiptExtractionSchema } from "@/lib/ai/receipt-ocr";
import { reconcileReceipt } from "@/lib/matching/reconciler";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({
  terminalId: z.string().min(1),
  extraction: ReceiptExtractionSchema,
});

/**
 * Simula el resultado de Claude Vision (sin gastar API) y ejecuta el MISMO
 * motor de conciliación que /api/payments/verify-photo.
 */
export async function POST(req: Request) {
  const blocked = await devGuard();
  if (blocked) return blocked;

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid_body", issues: parsed.error.issues }, { status: 400 });

  const terminal = await prisma.cashierTerminal.findUnique({ where: { id: parsed.data.terminalId } });
  if (!terminal) return NextResponse.json({ error: "terminal_not_found" }, { status: 404 });

  const outcome = await reconcileReceipt({
    orgId: terminal.organizationId,
    terminalId: terminal.id,
    terminalName: terminal.name,
    extraction: parsed.data.extraction,
    aiModel: "simulator",
    // La caja con esta terminal abierta mostrará la pantalla gigante en vivo
    source: "SIMULATOR",
  });
  return NextResponse.json(outcome);
}
