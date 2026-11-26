import type { BankSource } from "@prisma/client";

/** Correo entrante ya normalizado (independiente del proveedor: Postmark, Cloudflare, Resend...). */
export type NormalizedEmail = {
  from: string; // dirección del remitente en minúsculas
  fromName: string | null;
  recipients: string[]; // To + Cc + OriginalRecipient + Delivered-To (minúsculas)
  subject: string;
  text: string;
  html: string | null;
  headers: Record<string, string>; // nombres en minúsculas
  date: Date | null;
};

export type ParsedPayment = {
  bankSource: BankSource;
  amount: number;
  referenceNumber: string;
  senderName: string | null;
  transactionAt: Date;
};

export type ParseOutcome =
  | { kind: "notification"; parser: string; data: ParsedPayment }
  | { kind: "ignored"; parser: string; reason: string }
  | { kind: "unrecognized"; parser: string; reason: string };

export interface BankParser {
  id: string;
  /** ¿Este parser es responsable de este correo? (por dominio/contenido) */
  matches(email: NormalizedEmail): boolean;
  parse(email: NormalizedEmail): ParseOutcome;
}
