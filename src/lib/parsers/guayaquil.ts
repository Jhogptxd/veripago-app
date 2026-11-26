import type { BankParser } from "./types";
import { domainIs, parseWithLabels } from "./utils";

/**
 * Banco Guayaquil / PeiGo.
 * Notificación HTML con tabla: valor, fecha, cuenta origen enmascarada y número de referencia.
 * Regla (§7): match por referencia o monto exacto + ventana temporal estrecha (< 10 min).
 */
export const guayaquilParser: BankParser = {
  id: "guayaquil",

  matches(email) {
    return domainIs(email.from, "bancoguayaquil.com", "peigo.com.ec", "peigo.app");
  },

  parse(email) {
    return parseWithLabels(email, {
      parser: "guayaquil",
      bankSource: "GUAYAQUIL",
      amountLabels: ["valor acreditado", "valor recibido", "monto recibido", "valor", "monto"],
      refLabels: [
        "numero de referencia", "no\\.? de referencia", "referencia",
        "numero de comprobante", "comprobante", "secuencial",
      ],
      senderLabels: [
        "nombre del ordenante", "ordenante", "remitente", "enviado por", "nombre del remitente", "de parte de",
      ],
      dateLabels: ["fecha y hora", "fecha de la transaccion", "fecha"],
      timeLabels: ["hora"],
    });
  },
};
