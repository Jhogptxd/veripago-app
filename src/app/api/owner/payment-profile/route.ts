import { NextResponse } from "next/server";
import { getOwnerSession } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";
import { publish } from "@/lib/realtime/bus";
import { MAX_QR_DATA_URI_CHARS, PaymentProfileSchema, profileFromOrg } from "@/lib/payment-profile";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function ownerOrg() {
  const s = await getOwnerSession();
  return s ? prisma.organization.findUnique({ where: { id: s.orgId } }) : null;
}

export async function GET() {
  const org = await ownerOrg();
  if (!org) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  return NextResponse.json(profileFromOrg(org));
}

/** Guarda la ficha de cobro (banco, cuenta, titular, RUC/cédula y QR de DeUna). */
export async function PUT(req: Request) {
  const org = await ownerOrg();
  if (!org) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const raw = await req.text();
  if (raw.length > MAX_QR_DATA_URI_CHARS + 5_000) {
    return NextResponse.json({ error: "too_large", message: "La imagen del QR es muy pesada (máx. ~200 KB)." }, { status: 413 });
  }
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }
  const parsed = PaymentProfileSchema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return NextResponse.json({ error: "invalid", field: String(issue.path[0] ?? ""), message: issue.message }, { status: 400 });
  }
  const p = parsed.data;
  const updated = await prisma.organization.update({
    where: { id: org.id },
    data: {
      payBankName: p.bankName,
      payAccountType: p.accountType,
      payAccountNumber: p.accountNumber,
      payHolderName: p.holderName,
      payHolderId: p.holderId,
      deunaQrImage: p.qrImage,
      deunaQrPayload: p.qrPayload,
    },
  });
  await publish(org.id, { type: "settings.updated" });
  return NextResponse.json(profileFromOrg(updated));
}
