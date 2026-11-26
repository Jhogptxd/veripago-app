import type { BankNotification, CashierTerminal } from "@prisma/client";
import { decToNumber } from "@/lib/money";

/** Forma pública de un pago para la caja (sin datos de cuenta ni saldos). */
export type PaymentDTO = {
  id: string;
  bankSource: string;
  amount: number;
  referenceNumber: string;
  senderName: string | null;
  transactionAt: string;
  receivedAt: string;
  status: "AVAILABLE" | "CLAIMED" | "FLAGGED";
  claimedAt: string | null;
  claimedByName: string | null;
};

export function serializePayment(
  n: BankNotification & { claimedByTerminal?: Pick<CashierTerminal, "name"> | null },
): PaymentDTO {
  return {
    id: n.id,
    bankSource: n.bankSource,
    amount: decToNumber(n.amount),
    referenceNumber: n.referenceNumber,
    senderName: n.senderName,
    transactionAt: n.transactionAt.toISOString(),
    receivedAt: n.receivedAt.toISOString(),
    status: n.status,
    claimedAt: n.claimedAt?.toISOString() ?? null,
    // Nombre registrado al reclamar (se conserva aunque la caja se renombre o desactive)
    claimedByName: n.claimedByName ?? n.claimedByTerminal?.name ?? null,
  };
}
