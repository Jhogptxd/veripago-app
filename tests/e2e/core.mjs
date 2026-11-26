// E2E núcleo: webhook, parsers bancarios y motor de conciliación. Uso: node tests/e2e/core.mjs (servidor en :3000)
import { createRequire } from "node:module";
import path from "node:path";
const projectDir = process.argv[2] ?? process.cwd();
process.chdir(projectDir);
const require = createRequire(path.join(projectDir, "package.json"));
const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();
const B = "http://localhost:3000";
const SECRET = "whsec_veripago_secret_key_2026";

const org = await prisma.organization.findFirst({ where: { ownerEmail: "demo@veripago.app" }, include: { terminals: true } });
const [T1, T2] = org.terminals;
await prisma.$disconnect();

let fails = 0;
const check = (name, cond, extra = "") => {
  console.log(`${cond ? "PASS" : "FAIL"}  ${name} ${extra}`);
  if (!cond) fails++;
};
const post = async (url, body, headers = {}) => {
  const r = await fetch(B + url, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });
  return { status: r.status, body: await r.json().catch(() => null) };
};
const sim = (scenario, extra = {}) => post("/api/dev/simulate-email", { organizationId: org.id, scenario, ...extra });
const scan = (terminalId, e) =>
  post("/api/dev/simulate-scan", {
    terminalId,
    extraction: { is_bank_receipt: true, bank_detected: "DEUNA", amount: null, reference_number: null, sender_name: null, date_time_string: null, transfer_type: "DIRECT_OR_IMMEDIATE", visual_tampering_suspected: false, tampering_reasons: [], ...e },
  });
const rnd = () => String(Math.floor(10000000 + Math.random() * 89999999));

// ── Vía A: webhook + parsers ──
const r1 = await sim("deuna", { amount: 18.5, senderName: "carlos andres perez", reference: rnd() });
check("DeUna → created", r1.body?.webhook?.body?.status === "created", JSON.stringify(r1.body?.webhook?.body));
check("DeUna → bankSource DEUNA", r1.body?.webhook?.body?.bankSource === "DEUNA");
const deunaEmail = r1.body.email;
const r2 = await sim("pichincha_transfer", { amount: 25, senderName: "roberto mera", reference: rnd() + "12" });
check("Pichincha transferencia → created PICHINCHA", r2.body?.webhook?.body?.status === "created" && r2.body.webhook.body.bankSource === "PICHINCHA", JSON.stringify(r2.body?.webhook?.body));
const r3 = await sim("guayaquil", { amount: 1250.4, senderName: "ana torres", reference: rnd() });
check("Guayaquil → created (monto 1250.40)", r3.body?.webhook?.body?.status === "created" && r3.body.webhook.body.amount === 1250.4, JSON.stringify(r3.body?.webhook?.body));
const r4 = await sim("produbanco", { amount: 40, senderName: "diego cevallos", reference: rnd() });
check("Produbanco → created", r4.body?.webhook?.body?.status === "created", JSON.stringify(r4.body?.webhook?.body));
const r5 = await sim("pichincha_spi_pending", { amount: 60 });
check("SPI en proceso → ignored", r5.body?.webhook?.body?.status === "ignored", JSON.stringify(r5.body?.webhook?.body));
const r6 = await sim("spoofed_sender", { amount: 99 });
check("Remitente falso → ignored", r6.body?.webhook?.body?.status === "ignored", JSON.stringify(r6.body?.webhook?.body));
const r7 = await sim("replay", { email: deunaEmail });
check("Correo duplicado → duplicate", r7.body?.webhook?.body?.status === "duplicate", JSON.stringify(r7.body?.webhook?.body));
const r8 = await post("/api/webhooks/inbound-email", {});
check("Sin secreto → 401", r8.status === 401);
const r9 = await post(
  "/api/webhooks/inbound-email",
  { from: "Deuna <notificaciones@pichincha.com>", to: org.inboundEmailAlias, subject: "Recibiste un pago", text: "Recibiste un pago con Deuna!\nMonto recibido: $9,99\nPagado por: ANA PEREZ\nNúmero de transacción: " + rnd() },
  { "x-veripago-secret": SECRET },
);
check("Payload genérico texto plano (coma decimal) → 9.99", r9.body?.status === "created" && r9.body.amount === 9.99, JSON.stringify(r9.body));
const r10 = await post(`/api/webhooks/inbound-email?token=${SECRET}`, { from: "forwarding-noreply@google.com", to: org.inboundEmailAlias, subject: "(#123456789) Confirmación de reenvío de Gmail", text: "Código de confirmación: 123456789" });
check("Confirmación de reenvío Gmail → código", r10.body?.status === "forwarding_confirmation" && r10.body.code === "123456789", JSON.stringify(r10.body));
const raw = `From: Banco Pichincha <notificaciones@pichincha.com>\r\nTo: ${org.inboundEmailAlias}\r\nSubject: Transferencia recibida\r\nContent-Type: text/plain; charset=utf-8\r\n\r\nHas recibido una transferencia.\r\nNo. de comprobante: ${rnd()}\r\nMonto acreditado: USD 14.20\r\nOrdenante: LUIS GUERRERO\r\nFecha y hora: 10/11/2026 19:20:11\r\n`;
const r11 = await fetch(B + "/api/webhooks/inbound-email", { method: "POST", headers: { "Content-Type": "message/rfc822", Authorization: "Basic " + Buffer.from("postmark:" + SECRET).toString("base64") }, body: raw });
const b11 = await r11.json();
check("MIME crudo + Basic Auth → created 14.20", b11.status === "created" && b11.amount === 14.2, JSON.stringify(b11));

// ── Vía B: motor de conciliación ──
const deunaRef = r1.body.webhook.body.referenceNumber;
const s1 = await scan(T1.id, { amount: 18.5, reference_number: deunaRef, sender_name: "CARLOS ANDRES PEREZ" });
check("Escaneo válido → VERIFIED (REFERENCE)", s1.body?.result === "VERIFIED" && s1.body.matchStrategy === "REFERENCE", s1.body?.message);
const s2 = await scan(T2.id, { amount: 18.5, reference_number: deunaRef, sender_name: "CARLOS ANDRES PEREZ" });
check("Mismo comprobante en otra caja → ALREADY_CLAIMED", s2.body?.result === "ALREADY_CLAIMED", s2.body?.message);
const s3 = await scan(T1.id, { amount: 18.5, reference_number: "000" + deunaRef.slice(-5), sender_name: null });
check("Últimos 5 dígitos → ALREADY_CLAIMED", s3.body?.result === "ALREADY_CLAIMED", s3.body?.message);
const prodRef = r4.body.webhook.body.referenceNumber;
const s4 = await scan(T1.id, { amount: 400, reference_number: prodRef, sender_name: "DIEGO CEVALLOS" });
check("Monto alterado → AMOUNT_MISMATCH", s4.body?.result === "AMOUNT_MISMATCH", s4.body?.message);
const s5 = await scan(T1.id, { amount: 25, reference_number: "99999999", sender_name: "MARIA JOSE LOPEZ" });
check("Sin match de ref → fallback nombre → VERIFIED", s5.body?.result === "VERIFIED" && s5.body.matchStrategy === "AMOUNT_TIME_NAME", s5.body?.message);
const s6 = await scan(T1.id, { amount: 33.33, reference_number: rnd(), sender_name: "PEDRO PICAPIEDRA" });
check("Captura falsa → NOT_FOUND_IN_BANK danger", s6.body?.result === "NOT_FOUND_IN_BANK" && s6.body.severity === "danger", s6.body?.message);
const s7 = await scan(T1.id, { amount: 60, reference_number: rnd(), sender_name: "LUISA MERA", transfer_type: "INTERBANK_SPI_PENDING" });
check("SPI pendiente → NOT_FOUND warning", s7.body?.result === "NOT_FOUND_IN_BANK" && s7.body.severity === "warning", s7.body?.message);
const s8 = await scan(T1.id, { is_bank_receipt: false });
check("No es comprobante → NOT_FOUND", s8.body?.result === "NOT_FOUND_IN_BANK", s8.body?.message);
const s9 = await scan(T2.id, { amount: 25, reference_number: null, sender_name: "MARIA JOSE LOPEZ VERA" });
check("Replay sin referencia (monto+nombre ya reclamado) → ALREADY_CLAIMED", s9.body?.result === "ALREADY_CLAIMED", s9.body?.message);

// ── Concurrencia: 2 cajas reclaman el mismo pago al mismo tiempo ──
const r12 = await sim("deuna", { amount: 5.55, senderName: "race condition", reference: rnd() });
const raceRef = r12.body.webhook.body.referenceNumber;
const [a, b] = await Promise.all([
  scan(T1.id, { amount: 5.55, reference_number: raceRef }),
  scan(T2.id, { amount: 5.55, reference_number: raceRef }),
]);
const results = [a.body?.result, b.body?.result].sort();
check("Carrera de 2 cajas → 1 VERIFIED + 1 ALREADY_CLAIMED", results[0] === "ALREADY_CLAIMED" && results[1] === "VERIFIED", JSON.stringify(results));

// ── APIs protegidas ──
const g = await fetch(B + "/api/payments/available");
check("GET /api/payments/available sin sesión → 401", g.status === 401);
const c = await post("/api/payments/claim", { notificationId: "x" });
check("POST /api/payments/claim sin sesión → 401", c.status === 401);

console.log(fails ? `\n${fails} FALLAS` : "\nTODO OK");
process.exit(fails ? 1 : 0);
