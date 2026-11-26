import { NextResponse } from "next/server";
import * as z from "zod";
import { prisma } from "@/lib/prisma";
import { config } from "@/lib/env";
import { ensureSandbox, pruneSandbox } from "@/lib/demo-sandbox";
import { buildScenarioEmail, randomReference, toPostmarkPayload } from "@/lib/dev/email-templates";
import { normalizeInboundPayload } from "@/lib/inbound/normalize";
import { ingestInboundEmail } from "@/lib/inbound/ingest";
import { claimPayment } from "@/lib/payments/claim";
import { serializePayment } from "@/lib/payments/serialize";
import { reconcileReceipt } from "@/lib/matching/reconciler";
import { checkRateLimit, clientIp, RATE_RULES, registerFailure, tooManyRequests } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DEMO_AMOUNT = 15;
const EDITED_AMOUNT = 50;

const Body = z.discriminatedUnion("step", [
  z.object({ step: z.literal("pay"), customerName: z.string().max(40).optional() }),
  z.object({ step: z.literal("claim"), notificationId: z.string().min(1).max(64) }),
  z.object({ step: z.literal("replay"), notificationId: z.string().min(1).max(64) }),
  z.object({ step: z.literal("edited"), notificationId: z.string().min(1).max(64) }),
]);

/**
 * Demo comercial pública (/demo). Usa el MISMO motor real (parser bancario, conciliación,
 * reclamo atómico) sobre un negocio sandbox aislado. Limitada por IP.
 */
export async function POST(req: Request) {
  const key = `demo:${clientIp(req.headers)}`;
  const block = await checkRateLimit([key]);
  if (block.blocked) return tooManyRequests(block, "La demo tiene un límite de uso.");
  await registerFailure(key, RATE_RULES.demo); // cuenta cada acción

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid_body" }, { status: 400 });
  const b = parsed.data;
  const { org, terminal } = await ensureSandbox();
  void pruneSandbox(org.id);

  if (b.step === "pay") {
    // 1) El "banco" envía el correo de DeUna → pasa por el webhook real (normalizador + parser + ingesta)
    const email = buildScenarioEmail("deuna", {
      to: org.inboundEmailAlias,
      amount: DEMO_AMOUNT,
      senderName: (b.customerName?.trim() || "CLIENTE DEMO").toUpperCase(),
      reference: randomReference(8),
    });
    const result = await ingestInboundEmail(await normalizeInboundPayload(toPostmarkPayload(email)));
    if (result.status !== "created") return NextResponse.json({ error: "ingest_failed", detail: result }, { status: 500 });
    const n = await prisma.bankNotification.findUniqueOrThrow({
      where: { id: result.notificationId },
      include: { claimedByTerminal: { select: { name: true } } },
    });
    return NextResponse.json({
      payment: serializePayment(n),
      email: { from: email.from, subject: email.subject },
      business: org.name,
      terminal: terminal.name,
      parser: n.parserUsed,
    });
  }

  const n = await prisma.bankNotification.findFirst({ where: { id: b.notificationId, organizationId: org.id } });
  if (!n) return NextResponse.json({ error: "not_found", message: "Empieza la demo desde el paso 1." }, { status: 404 });

  if (b.step === "claim") {
    return NextResponse.json(await claimPayment(org.id, terminal, n.id));
  }

  if (n.status !== "CLAIMED") {
    return NextResponse.json({ error: "order", message: "Primero confirma el pago en el paso 2." }, { status: 409 });
  }
  // 3) Estafador: misma captura (replay) o captura con el monto editado → motor de conciliación real
  const edited = b.step === "edited";
  const outcome = await reconcileReceipt({
    orgId: org.id,
    terminalId: terminal.id,
    terminalName: "Caja 2 (otra caja)",
    aiModel: "demo",
    source: "DEMO",
    extraction: {
      is_bank_receipt: true,
      bank_detected: "DEUNA",
      amount: edited ? EDITED_AMOUNT : Number(n.amount),
      reference_number: n.referenceNumber,
      sender_name: n.senderName,
      date_time_string: null,
      transfer_type: "DIRECT_OR_IMMEDIATE",
      visual_tampering_suspected: edited,
      tampering_reasons: edited ? ["La tipografía del monto no coincide con el resto del comprobante"] : [],
    },
  });
  return NextResponse.json({ ...outcome, demoMode: config.devSimulatorEnabled ? "dev" : "prod" });
}
