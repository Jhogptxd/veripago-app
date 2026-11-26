/* eslint-disable @typescript-eslint/no-explicit-any -- script E2E sobre JSON sin tipar */
// E2E de funciones de demo comercial: voz, Gmail, escaneo en vivo, PNG de prueba, cierre y CSV. Uso: npx tsx tests/e2e/demo-features.mts
import { createRequire } from "node:module";
import { createHmac } from "node:crypto";
import path from "node:path";
import { pathToFileURL } from "node:url";
import fs from "node:fs";

const projectDir = process.argv[2] ?? process.cwd();
process.chdir(projectDir);
const req = createRequire(path.join(projectDir, "package.json"));
const { PrismaClient } = req("@prisma/client");
const imp = (p: string) => import(pathToFileURL(path.join(projectDir, p)).href);
const demoPng = await imp("src/lib/demo-png.ts");
const shift = await imp("src/lib/shift.ts");
const voice = await imp("src/lib/client/voice.ts");

const env = Object.fromEntries(
  fs.readFileSync(".env", "utf8").split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => {
    const i = l.indexOf("=");
    return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, "")];
  }),
);
const B = "http://localhost:3000";
const prisma = new PrismaClient();
const org = await prisma.organization.findFirst({ where: { ownerEmail: "demo@veripago.app" }, include: { terminals: { orderBy: { createdAt: "asc" } } } });
const T1 = org.terminals[0];

const sign = (o: object) => {
  const body = Buffer.from(JSON.stringify(o)).toString("base64url");
  return `${body}.${createHmac("sha256", env.SESSION_SECRET).update(body).digest("base64url")}`;
};
const exp = Math.floor(Date.now() / 1000) + 3600;
const terminalCookie = `vp_terminal=${sign({ kind: "terminal", orgId: org.id, terminalId: T1.id, shiftStartedAt: Date.now(), exp })}`;
const ownerCookie = `vp_owner=${sign({ kind: "owner", orgId: org.id, email: org.ownerEmail, exp })}`;

let fails = 0;
const check = (name: string, cond: boolean, extra = "") => {
  console.log(`${cond ? "PASS" : "FAIL"}  ${name} ${extra}`);
  if (!cond) fails++;
};
const post = async (url: string, body: unknown, headers: Record<string, string> = {}) => {
  const r = await fetch(B + url, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });
  return { status: r.status, body: await r.json().catch(() => null) };
};
const rnd = () => String(Math.floor(10000000 + Math.random() * 89999999));

// ── Unidades ──
check("WhatsApp 0991234567 → 593991234567", shift.normalizeEcuadorWhatsapp("0991234567") === "593991234567");
check("WhatsApp +593 99 123 4567", shift.normalizeEcuadorWhatsapp("+593 99 123 4567") === "593991234567");
check("Voz: 18.50 DeUna", voice.paymentAnnouncement("DEUNA", 18.5) === "Pago recibido en De Una por 18 dólares con 50 centavos", voice.paymentAnnouncement("DEUNA", 18.5));
check("Voz: 1.01 Pichincha", voice.paymentAnnouncement("PICHINCHA", 1.01) === "Pago recibido en Banco Pichincha por 1 dólar con 1 centavo");
check("Voz: 25 exactos", voice.paymentAnnouncement("GUAYAQUIL", 25) === "Pago recibido en Banco Guayaquil por 25 dólares exactos");

// ── 4. Gmail: confirmación de reenvío ──
const g = await post("/api/dev/simulate-email", { organizationId: org.id, scenario: "gmail_forwarding" });
const gb = g.body?.webhook?.body;
check("Gmail → forwarding_confirmation con código", gb?.status === "forwarding_confirmation" && /^\d{9}$/.test(gb.code ?? ""), JSON.stringify(gb));
check("Gmail → enlace https de mail-settings.google.com", typeof gb?.link === "string" && gb.link.startsWith("https://mail-settings.google.com/mail/vf-"), gb?.link);
check("Gmail → solicitante detectado", gb?.requestedBy === "dueno.negocio@gmail.com", gb?.requestedBy);
const orgAfter = await prisma.organization.findUnique({ where: { id: org.id } });
check("Gmail → guardado en Organization", orgAfter.gmailForwardingCode === gb?.code && orgAfter.gmailForwardingLink === gb?.link);
const spoof = await post(
  "/api/webhooks/inbound-email",
  { from: "soporte@gmail-verify.com", to: org.inboundEmailAlias, subject: "Confirmación de reenvío de Gmail", html: '<p>Código de confirmación: 111222333</p><a href="https://evil.example.com/mail/vf-x">confirmar</a><a href="https://mail.google.com/mail/vf-trap">x</a>' },
  { "x-veripago-secret": env.INBOUND_EMAIL_WEBHOOK_SECRET },
);
check("Confirmación falsa (remitente no Google) → sin enlace", spoof.body?.status === "forwarding_confirmation" && spoof.body.link === null, JSON.stringify(spoof.body));

// ── 2. Escaneo del simulador → evento en vivo para la caja ──
const avail = await prisma.bankNotification.findFirst({ where: { organizationId: org.id, status: "AVAILABLE" }, orderBy: { receivedAt: "desc" } });
const claimedN = await prisma.bankNotification.findFirst({ where: { organizationId: org.id, status: "CLAIMED" } });
const ac = new AbortController();
const events: any[] = [];
const sse = fetch(B + "/api/realtime/stream", { headers: { cookie: terminalCookie }, signal: ac.signal }).then(async (r) => {
  const reader = r.body!.getReader();
  const dec = new TextDecoder();
  let buf = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value);
    for (const m of buf.matchAll(/event: payments\ndata: (.+)\n/g)) events.push(JSON.parse(m[1]));
    buf = buf.slice(buf.lastIndexOf("\n\n") + 2);
  }
}).catch(() => {});
await new Promise((r) => setTimeout(r, 1200));
const ext = (o: object) => ({ is_bank_receipt: true, bank_detected: "DEUNA", amount: null, reference_number: null, sender_name: null, date_time_string: null, transfer_type: "DIRECT_OR_IMMEDIATE", visual_tampering_suspected: false, tampering_reasons: [], ...o });
const sc = await post("/api/dev/simulate-scan", { terminalId: T1.id, extraction: ext({ amount: Number(claimedN.amount), reference_number: claimedN.referenceNumber, sender_name: claimedN.senderName }) });
await new Promise((r) => setTimeout(r, 800));
ac.abort();
await sse;
const ev = events.find((e) => e.event?.type === "scan.completed" && e.event.id === sc.body?.scanId);
check("SSE de la caja recibe scan.completed (SIMULATOR, su terminal)", !!ev && ev.event.source === "SIMULATOR" && ev.event.terminalId === T1.id, JSON.stringify(ev?.event));
const detail = await fetch(`${B}/api/payments/scans/${sc.body?.scanId}`, { headers: { cookie: terminalCookie } }).then((r) => r.json());
check("Detalle del escaneo → danger ¡COMPROBANTE YA USADO!", detail.severity === "danger" && detail.title === "¡COMPROBANTE YA USADO!" && detail.result === "ALREADY_CLAIMED", JSON.stringify({ s: detail.severity, t: detail.title }));
const noAuth = await fetch(`${B}/api/payments/scans/${sc.body?.scanId}`);
check("Detalle sin sesión → 401", noAuth.status === 401);

// ── 2b. Comprobantes PNG de prueba por la cámara (sin API key) ──
// PNG 1x1 válido + chunk tEXt con la extracción esperada
const tiny = Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64"));
const pngFor = (o: object, salt: string) => {
  const withSalt = demoPng.insertPngText(tiny, "salt", salt); // imágenes distintas → hashes distintos
  return demoPng.insertPngText(withSalt, demoPng.DEMO_PNG_KEYWORD, demoPng.encodeDemoPayload(ext(o)));
};
check("PNG tEXt ida y vuelta", JSON.parse(JSON.stringify(demoPng.decodeDemoPayload(demoPng.readPngText(pngFor({ amount: 1 }, "x"), demoPng.DEMO_PNG_KEYWORD)))).amount === 1);
const upload = async (bytes: Uint8Array) => {
  const fd = new FormData();
  fd.append("image", new Blob([bytes], { type: "image/png" }), "c.png");
  const r = await fetch(B + "/api/payments/verify-photo", { method: "POST", body: fd, headers: { cookie: terminalCookie } });
  return { status: r.status, body: await r.json() };
};
const validPng = pngFor({ amount: Number(avail.amount), reference_number: avail.referenceNumber, sender_name: avail.senderName }, rnd());
const u1 = await upload(validPng);
check("Cámara: PNG válido → VERIFIED", u1.body?.result === "VERIFIED", `${u1.status} ${u1.body?.message}`);
const u2 = await upload(validPng);
check("Cámara: misma imagen otra vez → ALREADY_CLAIMED (IMAGE_HASH)", u2.body?.result === "ALREADY_CLAIMED" && u2.body.matchStrategy === "IMAGE_HASH", u2.body?.matchStrategy);
const other = await prisma.bankNotification.findFirst({ where: { organizationId: org.id, status: "AVAILABLE" } });
const u3 = await upload(pngFor({ amount: Number(other.amount) + 50, reference_number: other.referenceNumber, sender_name: other.senderName, visual_tampering_suspected: true, tampering_reasons: ["x"] }, rnd()));
check("Cámara: monto editado → AMOUNT_MISMATCH + extractedAmount", u3.body?.result === "AMOUNT_MISMATCH" && u3.body.extractedAmount === Number(other.amount) + 50, u3.body?.message);
const u4 = await upload(tiny);
check("Cámara: imagen sin datos y sin API key → 503 con guía", u4.status === 503 && /simulador/.test(u4.body?.message ?? ""), u4.body?.message);

// ── 3. Cierre de turno ──
const sum = await fetch(B + "/api/payments/shift-summary", { headers: { cookie: terminalCookie } }).then((r) => r.json());
const expectedClaims = await prisma.bankNotification.findMany({ where: { claimedByTerminalId: T1.id, status: "CLAIMED", claimedAt: { gte: new Date(sum.from) } } });
const expTotal = Math.round(expectedClaims.reduce((s: number, n: any) => s + Number(n.amount), 0) * 100) / 100;
check("Cierre: 4 orígenes fijos", ["DEUNA", "PICHINCHA", "GUAYAQUIL", "PRODUBANCO"].every((b) => sum.lines.some((l: any) => l.bank === b)), sum.lines.map((l: any) => l.bank).join(","));
check("Cierre: total y cantidad cuadran con la BD", sum.total === expTotal && sum.count === expectedClaims.length, `${sum.count} pagos · ${sum.total} vs ${expTotal}`);
check("Cierre: intentos de fraude contados", sum.fraudBlocked >= 3, String(sum.fraudBlocked));
const msg = shift.buildShiftMessage(sum);
check("Cierre: mensaje WhatsApp", msg.includes("Cierre de turno") && msg.includes("DeUna!") && shift.whatsappLink(sum).startsWith("https://wa.me/"), shift.whatsappLink(sum).slice(0, 40));

// ── 3b. Export CSV del dueño ──
const csvRes = await fetch(B + "/api/owner/export", { headers: { cookie: ownerCookie } });
const csvBytes = new Uint8Array(await csvRes.arrayBuffer());
// .text() elimina el BOM al decodificar: se verifica sobre los bytes crudos
const hasBom = csvBytes[0] === 0xef && csvBytes[1] === 0xbb && csvBytes[2] === 0xbf;
const csv = new TextDecoder("utf-8", { ignoreBOM: true }).decode(csvBytes);
check("CSV: 200 + adjunto", csvRes.status === 200 && (csvRes.headers.get("content-disposition") ?? "").includes(".csv"));
check("CSV: BOM + encabezado ; ", hasBom && csv.split("\r\n")[0].includes("Tipo;Fecha y hora;Banco / App;Monto (USD)"));
check("CSV: incluye conciliadas e intentos de estafa", csv.includes("Transacción bancaria") && csv.includes("Intento de estafa") && csv.includes("Conciliado"));
check("CSV: decimales con coma", /;\d+,\d{2};/.test(csv));
const csvNo = await fetch(B + "/api/owner/export");
check("CSV sin sesión → 401", csvNo.status === 401);

await prisma.$disconnect();
console.log(fails ? `\n${fails} FALLAS` : "\nTODO OK");
process.exit(fails ? 1 : 0);
