// Ficha de cobro del negocio (datos que la caja muestra al cliente). Seguro para cliente y servidor.
import * as z from "zod";

export type PaymentProfile = {
  bankName: string | null;
  accountType: "AHORROS" | "CORRIENTE" | null;
  accountNumber: string | null;
  holderName: string | null;
  holderId: string | null;
  qrImage: string | null; // data:image/...;base64,...
  qrPayload: string | null; // código o enlace del QR de DeUna
};

export const EC_BANKS = [
  "Banco Pichincha",
  "Banco Guayaquil",
  "Produbanco",
  "Banco del Pacífico",
  "Banco Internacional",
  "Banco Bolivariano",
  "Cooperativa JEP",
  "Banco del Austro",
];

/** Máximo de la imagen del QR guardada como Data URI (~220 KB binarios). */
export const MAX_QR_DATA_URI_CHARS = 300_000;
const DATA_URI_RE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

export function isImageDataUri(v: string) {
  return DATA_URI_RE.test(v);
}

/** Cédula ecuatoriana: 10 dígitos, provincia 01–24 o 30, dígito verificador módulo 10. */
export function isValidCedula(id: string): boolean {
  if (!/^\d{10}$/.test(id)) return false;
  const prov = Number(id.slice(0, 2));
  if (!((prov >= 1 && prov <= 24) || prov === 30)) return false;
  if (Number(id[2]) >= 6) return false;
  const sum = id
    .slice(0, 9)
    .split("")
    .reduce((acc, d, i) => {
      let n = Number(d) * (i % 2 === 0 ? 2 : 1);
      if (n > 9) n -= 9;
      return acc + n;
    }, 0);
  return (10 - (sum % 10)) % 10 === Number(id[9]);
}

/** RUC: 13 dígitos terminados en 001 (persona natural = cédula + 001; sociedades/públicas por estructura). */
export function isValidRuc(id: string): boolean {
  if (!/^\d{13}$/.test(id) || !id.endsWith("001")) return false;
  const prov = Number(id.slice(0, 2));
  if (!((prov >= 1 && prov <= 24) || prov === 30)) return false;
  const third = Number(id[2]);
  if (third < 6) return isValidCedula(id.slice(0, 10));
  return third === 6 || third === 9;
}

export function isValidEcuadorId(id: string) {
  return isValidCedula(id) || isValidRuc(id);
}

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional()
    .transform((v) => v ?? null);

export const PaymentProfileSchema = z.object({
  bankName: optionalText(60),
  accountType: z
    .enum(["AHORROS", "CORRIENTE", ""])
    .nullable()
    .optional()
    .transform((v) => (v ? v : null)),
  accountNumber: optionalText(20).refine((v) => v === null || /^\d{6,20}$/.test(v), "El número de cuenta solo lleva dígitos (6 a 20)"),
  holderName: optionalText(80),
  holderId: optionalText(13).refine((v) => v === null || isValidEcuadorId(v), "RUC o cédula inválido"),
  qrImage: z
    .string()
    .nullable()
    .optional()
    .transform((v) => (v ? v : null))
    .refine((v) => v === null || isImageDataUri(v), "El QR debe ser una imagen PNG, JPG o WEBP"),
  qrPayload: optionalText(500),
});

export function hasPaymentProfile(p: PaymentProfile) {
  return !!(p.qrImage || p.qrPayload || p.accountNumber);
}

type OrgLike = {
  payBankName: string | null;
  payAccountType: string | null;
  payAccountNumber: string | null;
  payHolderName: string | null;
  payHolderId: string | null;
  deunaQrImage: string | null;
  deunaQrPayload: string | null;
};

export function profileFromOrg(o: OrgLike): PaymentProfile {
  return {
    bankName: o.payBankName,
    accountType: o.payAccountType === "AHORROS" || o.payAccountType === "CORRIENTE" ? o.payAccountType : null,
    accountNumber: o.payAccountNumber,
    holderName: o.payHolderName,
    holderId: o.payHolderId,
    qrImage: o.deunaQrImage,
    qrPayload: o.deunaQrPayload,
  };
}
