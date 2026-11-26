import type { BankParser } from "./types";
import { domainIs, parseWithLabels } from "./utils";

/** Produbanco: notificación de crédito a cuenta. */
export const produbancoParser: BankParser = {
  id: "produbanco",

  matches(email) {
    return domainIs(email.from, "produbanco.com", "produbanco.com.ec");
  },

  parse(email) {
    return parseWithLabels(email, {
      parser: "produbanco",
      bankSource: "PRODUBANCO",
      amountLabels: ["monto acreditado", "valor acreditado", "monto", "valor"],
      refLabels: ["numero de referencia", "referencia", "no\\.? de comprobante", "comprobante", "documento"],
      senderLabels: ["nombre del ordenante", "ordenante", "remitente", "beneficiario origen"],
      dateLabels: ["fecha y hora", "fecha"],
      timeLabels: ["hora"],
    });
  },
};
