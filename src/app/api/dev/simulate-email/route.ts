import { NextResponse } from "next/server";
import * as z from "zod";
import { config } from "@/lib/env";
import { prisma } from "@/lib/prisma";
import { devGuard } from "@/lib/dev/guard";
import {
  buildScenarioEmail,
  randomAmount,
  randomName,
  randomReference,
  toPostmarkPayload,
  type SimulatedEmail,
} from "@/lib/dev/email-templates";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({
  organizationId: z.string().min(1),
  scenario: z.enum(["deuna", "pichincha_transfer", "pichincha_spi_pending", "guayaquil", "produbanco", "spoofed_sender", "gmail_forwarding", "replay"]),
  amount: z.number().positive().max(100000).optional(),
  senderName: z.string().max(80).optional(),
  reference: z.string().max(30).optional(),
  // Para "replay": el mismo correo exacto que se envió antes (el banco/Gmail lo reenvía 2 veces)
  email: z
    .object({ from: z.string(), fromName: z.string(), to: z.string(), subject: z.string(), html: z.string(), text: z.string(), date: z.string() })
    .optional(),
});

/**
 * Construye un correo bancario realista y lo envía (POST real, con el secreto)
 * al webhook /api/webhooks/inbound-email en formato Postmark Inbound.
 */
export async function POST(req: Request) {
  const blocked = await devGuard();
  if (blocked) return blocked;

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid_body", issues: parsed.error.issues }, { status: 400 });
  const b = parsed.data;

  const org = await prisma.organization.findUnique({ where: { id: b.organizationId } });
  if (!org) return NextResponse.json({ error: "org_not_found" }, { status: 404 });

  let email: SimulatedEmail;
  if (b.scenario === "replay") {
    if (!b.email) return NextResponse.json({ error: "missing_email_to_replay" }, { status: 400 });
    email = b.email;
  } else {
    email = buildScenarioEmail(b.scenario, {
      to: org.inboundEmailAlias,
      amount: b.amount ?? randomAmount(),
      senderName: (b.senderName?.trim() || randomName()).toUpperCase(),
      reference:
        b.reference?.trim() ||
        randomReference(b.scenario === "pichincha_transfer" || b.scenario === "gmail_forwarding" ? 10 : 8),
    });
  }

  const origin = new URL(req.url).origin;
  const started = Date.now();
  const res = await fetch(`${origin}/api/webhooks/inbound-email`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-veripago-secret": config.webhookSecret },
    body: JSON.stringify(toPostmarkPayload(email)),
  });
  const webhookResponse = await res.json().catch(() => ({}));

  return NextResponse.json({
    email,
    webhook: { status: res.status, latencyMs: Date.now() - started, body: webhookResponse },
  });
}
