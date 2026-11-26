// Datos de demostración: "Comercial & Market Central", 3 terminales y 5 notificaciones.
// Usado por prisma/seed.ts y por el botón "Reiniciar demo" del simulador.
import type { PrismaClient } from "@prisma/client";
import { Prisma } from "@prisma/client";
import { hashSecret } from "../auth/pin";

export const DEMO = {
  orgName: "Comercial & Market Central",
  ownerEmail: "demo@veripago.app",
  storeCode: "demo-comercio",
  terminals: [
    { name: "Caja Principal", kind: "CAJA", pin: "1234" },
    { name: "Caja 2", kind: "CAJA", pin: "2468" },
    { name: "Motorizado Delivery", kind: "MOTORIZADO", pin: "5678" },
  ],
} as const;

export function demoAlias(domain = process.env.INBOUND_EMAIL_DOMAIN || "inbound.veripago.app") {
  return `${DEMO.storeCode}@${domain}`;
}

export async function seedDemo(prisma: PrismaClient) {
  const alias = demoAlias();
  const demoPassword = process.env.DEMO_OWNER_PASSWORD || "demo1234";
  const orgData = {
    name: DEMO.orgName,
    storeCode: DEMO.storeCode,
    inboundEmailAlias: alias,
    ownerPasswordHash: hashSecret(demoPassword),
    ownerWhatsapp: null,
    // Suscripción del demo: plan Negocio pagado y vigente (para que las cajas funcionen)
    plan: "NEGOCIO" as const,
    subscriptionStatus: "ACTIVE" as const,
    monthlyPriceCents: 2499,
    currentPeriodEndsAt: new Date(Date.now() + 30 * 86_400_000),
    trialEndsAt: new Date(Date.now() - 86_400_000),
    isSandbox: false,
    // Ficha de cobro de DEMOSTRACIÓN (cuenta y RUC ficticios)
    payBankName: "Banco Pichincha",
    payAccountType: "AHORROS",
    payAccountNumber: "2201234567",
    payHolderName: "COMERCIAL & MARKET CENTRAL S.A.",
    payHolderId: "1790012345001",
    deunaQrImage: null,
    deunaQrPayload: "VERIPAGO-DEMO|QR DeUna de prueba|demo-comercio",
    gmailForwardingCode: null,
    gmailForwardingLink: null,
    gmailForwardingFrom: null,
    gmailForwardingAt: null,
  };

  let org = await prisma.organization.findUnique({ where: { ownerEmail: DEMO.ownerEmail } });
  if (org) {
    // Reinicio idempotente de los datos transaccionales del demo
    await prisma.shiftClose.deleteMany({ where: { organizationId: org.id } });
    await prisma.receiptScan.deleteMany({ where: { organizationId: org.id } });
    await prisma.inboundEmailLog.deleteMany({ where: { organizationId: org.id } });
    await prisma.bankNotification.deleteMany({ where: { organizationId: org.id } });
    await prisma.cashierTerminal.deleteMany({ where: { organizationId: org.id } });
    org = await prisma.organization.update({ where: { id: org.id }, data: orgData });
  } else {
    org = await prisma.organization.create({ data: { ...orgData, ownerEmail: DEMO.ownerEmail } });
  }

  // Secuencial para que el orden de creación sea estable (Caja Principal primero)
  const terminals = [];
  for (const t of DEMO.terminals) {
    terminals.push(
      await prisma.cashierTerminal.create({
        data: { organizationId: org.id, name: t.name, kind: t.kind, accessPinHash: hashSecret(t.pin) },
      }),
    );
  }
  const [caja, , moto] = terminals;

  const min = (m: number) => new Date(Date.now() - m * 60_000);
  const notifications = [
    { bankSource: "DEUNA", amount: "18.50", referenceNumber: "49281048", senderName: "CARLOS ANDRES PEREZ MORA", ago: 3, parserUsed: "pichincha-deuna" },
    { bankSource: "PICHINCHA", amount: "25.00", referenceNumber: "1029384756", senderName: "MARIA JOSE LOPEZ VERA", ago: 7, parserUsed: "pichincha-deuna" },
    { bankSource: "GUAYAQUIL", amount: "12.75", referenceNumber: "BG88273615", senderName: "ANA LUCIA TORRES SALAZAR", ago: 12, parserUsed: "guayaquil" },
    { bankSource: "DEUNA", amount: "7.25", referenceNumber: "49270011", senderName: "JUAN PABLO ANDRADE RUIZ", ago: 45, parserUsed: "pichincha-deuna", claimedBy: caja, claimedAgo: 40 },
    { bankSource: "PRODUBANCO", amount: "40.00", referenceNumber: "00918273", senderName: "DIEGO FERNANDO CEVALLOS", ago: 95, parserUsed: "produbanco", claimedBy: moto, claimedAgo: 80 },
  ] as const;

  for (const n of notifications) {
    const claimed = "claimedBy" in n;
    await prisma.bankNotification.create({
      data: {
        organizationId: org.id,
        bankSource: n.bankSource,
        amount: new Prisma.Decimal(n.amount),
        referenceNumber: n.referenceNumber,
        senderName: n.senderName,
        transactionAt: min(n.ago),
        receivedAt: min(n.ago),
        emailSubject: "Notificación simulada (seed)",
        parserUsed: n.parserUsed,
        status: claimed ? "CLAIMED" : "AVAILABLE",
        claimedAt: claimed ? min(n.claimedAgo) : null,
        claimedByTerminalId: claimed ? n.claimedBy.id : null,
        claimedByName: claimed ? n.claimedBy.name : null,
      },
    });
  }

  return { org, terminals };
}
