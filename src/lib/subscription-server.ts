import "server-only";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { config } from "@/lib/env";
import { subscriptionState, supportWhatsappLink } from "@/lib/subscription";

export async function orgSubscription(orgId: string) {
  const org = await prisma.organization.findUniqueOrThrow({
    where: { id: orgId },
    select: { name: true, storeCode: true, plan: true, subscriptionStatus: true, trialEndsAt: true, currentPeriodEndsAt: true, isSandbox: true },
  });
  return { org, state: subscriptionState(org), supportUrl: supportWhatsappLink(config.supportWhatsapp, org) };
}

/**
 * Las APIs de la caja (reclamar, escanear, buscar por dígitos, lista de pagos) responden
 * 402 Payment Required si el negocio está suspendido o su prueba/mes venció.
 */
export async function subscriptionGuard(orgId: string): Promise<NextResponse | null> {
  const { state, supportUrl } = await orgSubscription(orgId);
  if (!state.blocked) return null;
  return NextResponse.json(
    { error: "subscription_blocked", status: state.status, title: state.title, message: state.message, supportUrl },
    { status: 402 },
  );
}
