import type { BankParser } from "./types";
import { domainIs, parseWithLabels, stripAccents } from "./utils";

/**
 * Banco Pichincha (transferencia directa) y DeUna! (billetera de Banco Pichincha).
 *
 * Reglas (Blueprint §7):
 * - DeUna es inmediato: monto, fecha, hora, nombre completo del pagador y No. de transacción.
 * - Pichincha transferencia: No. de documento/comprobante, monto acreditado, fecha y ordenante.
 * - Se descartan avisos de transferencias interbancarias SPI "en proceso" (no acreditadas).
 */
export const pichinchaDeunaParser: BankParser = {
  id: "pichincha-deuna",

  matches(email) {
    return (
      domainIs(email.from, "pichincha.com", "deuna.app", "deuna.ec", "bancopichincha.com.ec") ||
      /deuna/i.test(email.subject)
    );
  },

  parse(email) {
    const isDeuna = /deuna/i.test(
      stripAccents(`${email.from} ${email.fromName ?? ""} ${email.subject} ${email.text} ${email.html ?? ""}`),
    );
    return parseWithLabels(email, {
      parser: "pichincha-deuna",
      bankSource: isDeuna ? "DEUNA" : "PICHINCHA",
      amountLabels: [
        "monto recibido", "monto acreditado", "valor recibido", "valor acreditado",
        "monto de la transferencia", "monto", "valor",
      ],
      refLabels: [
        "numero de transaccion", "no\\.? de transaccion", "nro\\.? de transaccion",
        "numero de comprobante", "no\\.? de comprobante", "nro\\.? de comprobante",
        "numero de documento", "no\\.? de documento", "nro\\.? documento",
        "comprobante", "documento", "referencia",
      ],
      senderLabels: [
        "pagado por", "nombre del ordenante", "ordenante", "remitente", "enviado por",
        "de parte de", "nombre del pagador", "pagador", "cliente",
      ],
      dateLabels: ["fecha y hora", "fecha de la transaccion", "fecha de transaccion", "fecha"],
      timeLabels: ["hora"],
    });
  },
};
