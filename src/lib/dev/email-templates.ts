// Plantillas de correos bancarios ecuatorianos para el simulador local y el seed.
// Imitan la ESTRUCTURA típica (tablas HTML con etiqueta/valor) de las notificaciones
// de DeUna!, Banco Pichincha, Banco Guayaquil y Produbanco. No son correos reales.

export type EmailScenario =
  | "deuna"
  | "pichincha_transfer"
  | "pichincha_spi_pending"
  | "guayaquil"
  | "produbanco"
  | "spoofed_sender"
  | "gmail_forwarding";

export type SimulatedEmail = {
  from: string;
  fromName: string;
  to: string;
  subject: string;
  html: string;
  text: string;
  date: string;
};

export type ScenarioInput = {
  to: string;
  amount: number;
  senderName: string;
  reference: string;
  at?: Date;
};

export const SAMPLE_NAMES = [
  "CARLOS ANDRES PEREZ MORA",
  "MARIA JOSE LOPEZ VERA",
  "JUAN PABLO ANDRADE RUIZ",
  "ANA LUCIA TORRES SALAZAR",
  "DIEGO FERNANDO CEVALLOS",
  "GABRIELA ESTEFANIA NARVAEZ",
  "LUIS ALBERTO GUERRERO",
  "PAMELA ALEJANDRA MOREIRA",
];

export function randomReference(digits = 8): string {
  let s = String(1 + Math.floor(Math.random() * 9));
  while (s.length < digits) s += Math.floor(Math.random() * 10);
  return s;
}

export function randomAmount(): number {
  const options = [3.5, 4.75, 7.25, 12, 15, 18.5, 22.4, 27.9, 35, 48.6];
  return options[Math.floor(Math.random() * options.length)];
}

export function randomName(): string {
  return SAMPLE_NAMES[Math.floor(Math.random() * SAMPLE_NAMES.length)];
}

function pad(n: number) {
  return String(n).padStart(2, "0");
}

/** Fecha en hora de Ecuador (UTC-5). */
function ecParts(d: Date) {
  const l = new Date(d.getTime() - 5 * 3600_000);
  return {
    dmy: `${pad(l.getUTCDate())}/${pad(l.getUTCMonth() + 1)}/${l.getUTCFullYear()}`,
    ymd: `${l.getUTCFullYear()}-${pad(l.getUTCMonth() + 1)}-${pad(l.getUTCDate())}`,
    hm: `${pad(l.getUTCHours())}:${pad(l.getUTCMinutes())}`,
    hms: `${pad(l.getUTCHours())}:${pad(l.getUTCMinutes())}:${pad(l.getUTCSeconds())}`,
  };
}

function money(n: number) {
  return n.toFixed(2);
}

function table(rows: [string, string][]) {
  return `<table cellpadding="6" cellspacing="0" style="border-collapse:collapse;font-family:Arial,sans-serif;font-size:14px">${rows
    .map(
      ([k, v]) =>
        `<tr><td style="color:#555;border-bottom:1px solid #eee">${k}</td><td style="font-weight:bold;border-bottom:1px solid #eee">${v}</td></tr>`,
    )
    .join("")}</table>`;
}

function wrap(brandColor: string, brand: string, title: string, body: string) {
  return `<!doctype html><html><head><meta charset="utf-8"><title>${brand}</title></head><body style="margin:0;background:#f4f4f4">
<table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table width="560" cellpadding="0" cellspacing="0" style="background:#fff">
<tr><td style="background:${brandColor};color:#fff;padding:18px;font:bold 18px Arial">${brand}</td></tr>
<tr><td style="padding:20px;font-family:Arial"><h2 style="margin:0 0 12px">${title}</h2>${body}
<p style="color:#888;font-size:11px;margin-top:24px">Este es un correo automático, por favor no respondas. Nunca te pediremos tus claves.</p></td></tr>
</table></td></tr></table></body></html>`;
}

export function buildScenarioEmail(scenario: EmailScenario, input: ScenarioInput): SimulatedEmail {
  const at = input.at ?? new Date();
  const p = ecParts(at);
  const amt = money(input.amount);
  const date = at.toUTCString();

  switch (scenario) {
    case "deuna": {
      const html = wrap("#5A2D82", "Deuna!", "¡Recibiste un pago!", `
<p>Hola, recibiste un pago con <b>Deuna!</b> en tu cuenta Banco Pichincha.</p>
${table([
  ["Monto recibido", `$${amt}`],
  ["Pagado por", input.senderName],
  ["Fecha", p.dmy],
  ["Hora", p.hm],
  ["Número de transacción", input.reference],
  ["Cuenta acreditada", "Ahorros ****4521"],
])}`);
      return {
        from: "notificaciones@pichincha.com",
        fromName: "Deuna! Banco Pichincha",
        to: input.to,
        subject: "¡Recibiste un pago con Deuna!",
        html,
        text: `Recibiste un pago con Deuna! Monto recibido: $${amt}. Pagado por: ${input.senderName}. Número de transacción: ${input.reference}.`,
        date,
      };
    }
    case "pichincha_transfer": {
      const html = wrap("#0F265C", "Banco Pichincha", "Notificación de Transferencia Recibida", `
<p>Estimado cliente, te informamos que has recibido una transferencia que fue acreditada en tu cuenta.</p>
${table([
  ["No. de comprobante", input.reference],
  ["Monto acreditado", `USD ${amt}`],
  ["Ordenante", input.senderName],
  ["Banco ordenante", "Banco Pichincha"],
  ["Fecha y hora", `${p.dmy} ${p.hms}`],
  ["Cuenta destino", "Corriente ****7710"],
])}`);
      return {
        from: "notificaciones@pichincha.com",
        fromName: "Banco Pichincha",
        to: input.to,
        subject: "Banco Pichincha: Notificación de Transferencia Recibida",
        html,
        text: "",
        date,
      };
    }
    case "pichincha_spi_pending": {
      const html = wrap("#0F265C", "Banco Pichincha", "Transferencia interbancaria en proceso", `
<p>Se ha registrado una transferencia interbancaria SPI a tu favor. La transferencia está <b>en proceso</b> y será acreditada según los horarios del Banco Central del Ecuador.</p>
${table([
  ["No. de documento", input.reference],
  ["Monto", `USD ${amt}`],
  ["Ordenante", input.senderName],
  ["Institución de origen", "Cooperativa JEP"],
  ["Fecha", `${p.dmy} ${p.hm}`],
])}`);
      return {
        from: "notificaciones@pichincha.com",
        fromName: "Banco Pichincha",
        to: input.to,
        subject: "Banco Pichincha: Transferencia interbancaria SPI en proceso",
        html,
        text: "",
        date,
      };
    }
    case "guayaquil": {
      const html = wrap("#E6007E", "Banco Guayaquil", "Recibiste una transferencia", `
<p>Te confirmamos que recibiste dinero en tu cuenta. El valor ya está acreditado.</p>
${table([
  ["Valor", `$${amt}`],
  ["Fecha", `${p.ymd} ${p.hm}`],
  ["Cuenta origen", "******8812"],
  ["Ordenante", input.senderName],
  ["Número de referencia", `BG${input.reference}`],
])}`);
      return {
        from: "bancavirtual@bancoguayaquil.com",
        fromName: "Banco Guayaquil",
        to: input.to,
        subject: "Banco Guayaquil - Transferencia recibida",
        html,
        text: "",
        date,
      };
    }
    case "produbanco": {
      const html = wrap("#00843D", "Produbanco", "Notificación de crédito a su cuenta", `
<p>Le informamos que se ha realizado un crédito a su cuenta. El monto fue acreditado exitosamente.</p>
${table([
  ["Monto acreditado", `USD ${amt}`],
  ["Nombre del ordenante", input.senderName],
  ["Referencia", input.reference],
  ["Fecha y hora", `${p.dmy} ${p.hm}`],
])}`);
      return {
        from: "notificaciones@produbanco.com",
        fromName: "Produbanco",
        to: input.to,
        subject: "Produbanco: Crédito a su cuenta",
        html,
        text: "",
        date,
      };
    }
    case "gmail_forwarding": {
      // Réplica de la estructura del correo de verificación de reenvío de Gmail (en español)
      const code = input.reference.replace(/\D/g, "").padEnd(9, "7").slice(0, 9);
      const requester = "dueno.negocio@gmail.com";
      const token = Math.random().toString(36).slice(2, 12);
      const link = `https://mail-settings.google.com/mail/vf-%5BANGjdJ_${token}%5D-SIMULADO${code}`;
      const html = `<html><body style="font-family:Arial,sans-serif;font-size:14px">
<p>${requester} ha solicitado reenviar automáticamente correo a tu dirección de correo electrónico ${input.to}.</p>
<p>Código de confirmación: ${code}</p>
<p>Para permitir que ${requester} reenvíe automáticamente correo a tu dirección, haz clic en el vínculo que aparece a continuación para confirmar la solicitud:</p>
<p><a href="${link}">${link}</a></p>
<p>Si haces clic en el vínculo y aparece como roto, cópialo y pégalo en una nueva ventana del navegador. Si no puedes acceder al vínculo, puedes enviar el código de confirmación ${code} a ${requester}.</p>
<p>Gracias por usar Gmail.</p><p>Atentamente,<br>El equipo de Gmail</p>
<p>Si no aprobaste esta solicitud, no tienes que hacer nada. ${requester} no podrá reenviar automáticamente mensajes a tu dirección de correo electrónico.</p>
</body></html>`;
      return {
        from: "forwarding-noreply@google.com",
        fromName: "Equipo de Gmail",
        to: input.to,
        subject: `(#${code}) Confirmación de reenvío de Gmail - Recibir correo de ${requester}`,
        html,
        text: `${requester} ha solicitado reenviar automáticamente correo a tu dirección de correo electrónico ${input.to}.\nCódigo de confirmación: ${code}\n\n${link}`,
        date,
      };
    }
    case "spoofed_sender": {
      // Estafador intentando inyectar un pago falso enviando un correo directo al alias
      const html = wrap("#5A2D82", "Deuna!", "¡Recibiste un pago!", table([
        ["Monto recibido", `$${amt}`],
        ["Pagado por", input.senderName],
        ["Número de transacción", input.reference],
      ]));
      return {
        from: "deuna-pagos@gmail.com",
        fromName: "Deuna Pagos",
        to: input.to,
        subject: "¡Recibiste un pago con Deuna!",
        html,
        text: "",
        date,
      };
    }
  }
}

/** Payload con el formato JSON de Postmark Inbound (lo que recibe el webhook en producción). */
export function toPostmarkPayload(email: SimulatedEmail) {
  return {
    From: `${email.fromName} <${email.from}>`,
    FromName: email.fromName,
    FromFull: { Email: email.from, Name: email.fromName },
    To: email.to,
    ToFull: [{ Email: email.to, Name: "" }],
    OriginalRecipient: email.to,
    Subject: email.subject,
    Date: email.date,
    HtmlBody: email.html,
    TextBody: email.text,
    Headers: [{ Name: "X-VeriPago-Simulator", Value: "true" }],
  };
}
