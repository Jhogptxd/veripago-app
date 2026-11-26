import "server-only";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { toDecimal } from "@/lib/money";
import { parseBankEmail } from "@/lib/parsers";
import type { NormalizedEmail } from "@/lib/parsers/types";
import { extractForwardingConfirmation, isForwardingConfirmation } from "./gmail-forwarding";
import { publish } from "@/lib/realtime/bus";

export type IngestResult =
  | { status: "created"; notificationId: string; amount: number; bankSource: string; referenceNumber: string }
  | { status: "duplicate"; notificationId: string | null; reason: string }
  | { status: "ignored"; reason: string }
  | { status: "forwarding_confirmation"; code: string | null; link: string | null; requestedBy: string | null }
  | { status: "unknown_recipient"; recipients: string[] }
  | { status: "error"; reason: string };

/** Busca la organización dueña del alias de recepción (local-8492@inbound.veripago.app). */
async function resolveOrganization(recipients: string[]) {
  if (recipients.length === 0) return null;
  const exact = await prisma.organization.findFirst({
    where: { inboundEmailAlias: { in: recipients } },
  });
  if (exact) return exact;
  // Tolerancia: mismo local-part con otro dominio (útil en staging con dominios de prueba)
  const locals = recipients.map((r) => r.split("@")[0]).filter(Boolean);
  const all = await prisma.organization.findMany({
    where: { OR: locals.map((l) => ({ inboundEmailAlias: { startsWith: `${l}@` } })) },
    take: 2,
  });
  return all.length === 1 ? all[0] : null;
}


export async function ingestInboundEmail(email: NormalizedEmail): Promise<IngestResult> {
  const org = await resolveOrganization(email.recipients);
  const toAddress = email.recipients[0] ?? "";
  const baseLog = {
    toAddress,
    fromAddress: email.from,
    subject: email.subject.slice(0, 300),
  };

  if (!org) {
    await prisma.inboundEmailLog.create({
      data: { ...baseLog, status: "IGNORED", reason: "UNKNOWN_RECIPIENT" },
    });
    return { status: "unknown_recipient", recipients: email.recipients };
  }

  if (isForwardingConfirmation(email)) {
    const fwd = extractForwardingConfirmation(email);
    await prisma.organization.update({
      where: { id: org.id },
      data: {
        gmailForwardingCode: fwd.code,
        gmailForwardingLink: fwd.link,
        gmailForwardingFrom: fwd.requestedBy,
        gmailForwardingAt: new Date(),
      },
    });
    await prisma.inboundEmailLog.create({
      data: { ...baseLog, organizationId: org.id, status: "FORWARDING_CONFIRMATION", reason: fwd.code },
    });
    await publish(org.id, { type: "settings.updated" });
    return { status: "forwarding_confirmation", code: fwd.code, link: fwd.link, requestedBy: fwd.requestedBy };
  }

  const outcome = await parseBankEmail(email);

  if (outcome.kind !== "notification") {
    await prisma.inboundEmailLog.create({
      data: {
        ...baseLog,
        organizationId: org.id,
        status: outcome.kind === "ignored" ? "IGNORED" : "ERROR",
        reason: `[${outcome.parser}] ${outcome.reason}`.slice(0, 500),
      },
    });
    return outcome.kind === "ignored"
      ? { status: "ignored", reason: outcome.reason }
      : { status: "error", reason: outcome.reason };
  }

  const { data } = outcome;
  try {
    const notification = await prisma.bankNotification.create({
      data: {
        organizationId: org.id,
        bankSource: data.bankSource,
        amount: toDecimal(data.amount),
        referenceNumber: data.referenceNumber,
        senderName: data.senderName,
        transactionAt: data.transactionAt,
        emailSubject: email.subject.slice(0, 300),
        parserUsed: outcome.parser,
      },
    });
    await prisma.inboundEmailLog.create({
      data: { ...baseLog, organizationId: org.id, status: "PARSED", notificationId: notification.id },
    });
    await publish(org.id, { type: "payment.created", id: notification.id });
    return {
      status: "created",
      notificationId: notification.id,
      amount: data.amount,
      bankSource: data.bankSource,
      referenceNumber: data.referenceNumber,
    };
  } catch (err) {
    // Índice único (organizationId, bankSource, referenceNumber): el banco/Gmail reenvió el mismo correo
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      const existing = await prisma.bankNotification.findUnique({
        where: {
          organizationId_bankSource_referenceNumber: {
            organizationId: org.id,
            bankSource: data.bankSource,
            referenceNumber: data.referenceNumber,
          },
        },
        select: { id: true },
      });
      await prisma.inboundEmailLog.create({
        data: {
          ...baseLog,
          organizationId: org.id,
          status: "DUPLICATE",
          reason: `Comprobante ${data.referenceNumber} ya registrado`,
          notificationId: existing?.id,
        },
      });
      return { status: "duplicate", notificationId: existing?.id ?? null, reason: "Comprobante ya registrado" };
    }
    throw err;
  }
}
