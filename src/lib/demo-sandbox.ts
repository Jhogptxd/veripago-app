import "server-only";
import { prisma } from "@/lib/prisma";
import { config } from "@/lib/env";
import { hashSecret } from "@/lib/auth/pin";
import { randomBytes } from "node:crypto";

/**
 * Negocio "sandbox" de la demo pública /demo. Está aislado de los negocios reales
 * (isSandbox = true: fuera de las métricas del SuperAdmin) y se limpia solo.
 */
export const SANDBOX = {
  storeCode: "demo-en-vivo",
  name: "Tienda Demo VeriPago",
  ownerEmail: "sandbox-demo@veripago.app",
  terminalName: "Caja Demo",
};

const KEEP_HOURS = 3;

export async function ensureSandbox() {
  let org = await prisma.organization.findUnique({
    where: { storeCode: SANDBOX.storeCode },
    include: { terminals: { where: { isActive: true }, take: 1 } },
  });
  if (!org) {
    org = await prisma.organization.create({
      data: {
        name: SANDBOX.name,
        storeCode: SANDBOX.storeCode,
        ownerEmail: SANDBOX.ownerEmail,
        inboundEmailAlias: `${SANDBOX.storeCode}@${config.inboundDomain}`,
        // Sin contraseña utilizable: nadie puede entrar al panel de este negocio
        ownerPasswordHash: hashSecret(randomBytes(32).toString("hex")),
        isSandbox: true,
        plan: "CADENA",
        subscriptionStatus: "ACTIVE",
        currentPeriodEndsAt: new Date("2099-12-31T00:00:00Z"),
        terminals: { create: { name: SANDBOX.terminalName, kind: "CAJA", accessPinHash: hashSecret(randomBytes(16).toString("hex")) } },
      },
      include: { terminals: { where: { isActive: true }, take: 1 } },
    });
  }
  return { org, terminal: org.terminals[0] };
}

/** Limpieza oportunista de la actividad vieja del sandbox (sin cron). */
export async function pruneSandbox(orgId: string) {
  if (Math.random() > 0.2) return;
  const before = new Date(Date.now() - KEEP_HOURS * 3600_000);
  await prisma.receiptScan.deleteMany({ where: { organizationId: orgId, createdAt: { lt: before } } });
  await prisma.inboundEmailLog.deleteMany({ where: { organizationId: orgId, createdAt: { lt: before } } });
  await prisma.bankNotification.deleteMany({ where: { organizationId: orgId, receivedAt: { lt: before } } });
}
