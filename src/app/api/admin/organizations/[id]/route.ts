import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth/session";
import { AdminActionSchema, applyAdminAction } from "@/lib/admin";
import { subscriptionState } from "@/lib/subscription";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Acción de facturación sobre un negocio: { action: "set_plan" | "activate_month" | "extend_trial" | "suspend" | "reactivate" } */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await getAdminSession())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const parsed = AdminActionSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid_action", issues: parsed.error.issues }, { status: 400 });
  const org = await applyAdminAction((await params).id, parsed.data);
  if (!org) return NextResponse.json({ error: "not_found" }, { status: 404 });
  return NextResponse.json({
    id: org.id,
    plan: org.plan,
    subscriptionStatus: org.subscriptionStatus,
    monthlyPriceCents: org.monthlyPriceCents,
    trialEndsAt: org.trialEndsAt,
    currentPeriodEndsAt: org.currentPeriodEndsAt,
    effective: subscriptionState(org),
  });
}
