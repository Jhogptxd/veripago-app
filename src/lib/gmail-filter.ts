// Guía de filtro de Gmail para reenviar SOLO las notificaciones de acreditación de los bancos.

export const BANK_SENDERS = [
  { bank: "Banco Pichincha", match: "notificaciones@pichincha.com", note: "Transferencias recibidas" },
  { bank: "DeUna!", match: "deuna", note: "Pagos DeUna (llegan desde Pichincha)" },
  { bank: "Banco Guayaquil / PeiGo", match: "bancoguayaquil.com", note: "Transferencias recibidas" },
  { bank: "Produbanco", match: "produbanco.com", note: "Créditos a cuenta" },
] as const;

export const GMAIL_FILTER_FROM = BANK_SENDERS.map((b) => b.match).join(" OR ");
export const GMAIL_FILTER_WORDS = "recibiste OR recibido OR acreditado OR acreditación OR crédito";
export const GMAIL_FILTER_QUERY = `from:(${GMAIL_FILTER_FROM}) {${GMAIL_FILTER_WORDS.replace(/ OR /g, " ")}}`;
export const GMAIL_SEARCH_URL = `https://mail.google.com/mail/u/0/#search/${encodeURIComponent(GMAIL_FILTER_QUERY)}`;
export const GMAIL_FORWARDING_SETTINGS_URL = "https://mail.google.com/mail/u/0/#settings/fwdandpop";
