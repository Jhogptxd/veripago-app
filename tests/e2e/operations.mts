/* eslint-disable @typescript-eslint/no-explicit-any -- script E2E sobre JSON sin tipar */
// E2E operativo: ficha de cobro/QR, coincidencia de cobro, PWA, evidencia de capturas y simulador multi-negocio.
// Uso: npx tsx tests/e2e/operations.mts (servidor en :3000)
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
const profileLib = await imp("src/lib/payment-profile.ts");
const chargeLib = await imp("src/lib/charge.ts");
const demoPng = await imp("src/lib/demo-png.ts");

const env = Object.fromEntries(
  fs.readFileSync(".env", "utf8").split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => {
    const i = l.indexOf("=");
    return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, "")];
  }),
);
const B = "http://localhost:3000";
const prisma = new PrismaClient();

let fails = 0;
const check = (name: string, cond: boolean, extra = "") => {
  console.log(`${cond ? "PASS" : "FAIL"}  ${name} ${extra}`);
  if (!cond) fails++;
};
const sign = (o: object) => {
  const body = Buffer.from(JSON.stringify(o)).toString("base64url");
  return `${body}.${createHmac("sha256", env.SESSION_SECRET).update(body).digest("base64url")}`;
};
const exp = Math.floor(Date.now() / 1000) + 3600;
const ownerCookie = (org: any) => `vp_owner=${sign({ kind: "owner", orgId: org.id, email: org.ownerEmail, exp })}`;
const terminalCookie = (orgId: string, terminalId: string) =>
  `vp_terminal=${sign({ kind: "terminal", orgId, terminalId, shiftStartedAt: Date.now(), exp })}`;
const pngSize = (buf: Uint8Array) => ({ w: new DataView(buf.buffer, buf.byteOffset).getUint32(16), h: new DataView(buf.buffer, buf.byteOffset).getUint32(20) });
const isPng = (buf: Uint8Array) => buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;

// ── 0. Base de datos limpia: solo el seed ──
// (el negocio sandbox de la demo pública /demo no cuenta: está aislado y fuera de métricas)
const orgs = await prisma.organization.findMany({ where: { isSandbox: false }, select: { storeCode: true } });
check("BD: el negocio de prueba anterior ya no existe", !orgs.some((o: any) => o.storeCode === "farmacia-san-jose-norte"));
check("BD: solo queda el negocio demo", orgs.length === 1 && orgs[0].storeCode === "demo-comercio", orgs.map((o: any) => o.storeCode).join(","));

const demo = await prisma.organization.findUnique({ where: { storeCode: "demo-comercio" }, include: { terminals: { orderBy: { createdAt: "asc" } } } });
const caja = demo.terminals[0];
const OWNER = ownerCookie(demo);
const CAJA = terminalCookie(demo.id, caja.id);

// ── 1. Validación de RUC / cédula ecuatorianos ──
check("Cédula válida 1710034065", profileLib.isValidCedula("1710034065"));
check("Cédula con dígito verificador errado", !profileLib.isValidCedula("1710034066"));
check("RUC persona natural 1710034065001", profileLib.isValidRuc("1710034065001"));
check("RUC sociedad 1790012345001", profileLib.isValidRuc("1790012345001"));
check("RUC que no termina en 001 es inválido", !profileLib.isValidRuc("1790012345002"));

// ── 1b. Ficha de cobro del negocio (API del dueño + lectura desde la caja) ──
const put = (body: unknown, cookie = OWNER) =>
  fetch(`${B}/api/owner/payment-profile`, { method: "PUT", headers: { "Content-Type": "application/json", cookie }, body: JSON.stringify(body) });
const seeded = await fetch(`${B}/api/owner/payment-profile`, { headers: { cookie: OWNER } }).then((r) => r.json());
check("Ficha demo: Banco Pichincha · ahorros · RUC válido", seeded.bankName === "Banco Pichincha" && seeded.accountType === "AHORROS" && seeded.holderId === "1790012345001");
check("Ficha sin sesión → 401", (await fetch(`${B}/api/owner/payment-profile`)).status === 401);
const badRuc = await put({ ...seeded, holderId: "1790012345002" });
check("RUC inválido → 400 en holderId", badRuc.status === 400 && (await badRuc.json()).field === "holderId");
const badAcc = await put({ ...seeded, accountNumber: "12-34" });
check("Cuenta con letras/guiones → 400", badAcc.status === 400);
const badQr = await put({ ...seeded, qrImage: "data:text/html;base64,PHNjcmlwdD4=" });
check("QR que no es imagen (text/html) → 400", badQr.status === 400);
const huge = await put({ ...seeded, qrImage: `data:image/png;base64,${"A".repeat(320_000)}` });
check("QR demasiado pesado → 413", huge.status === 413);
const tinyPng = Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64"));
const qrDataUri = `data:image/png;base64,${Buffer.from(tinyPng).toString("base64")}`;
const ok = await put({ ...seeded, accountType: "CORRIENTE", holderId: "1710034065001", qrImage: qrDataUri, qrPayload: null });
const okBody = await ok.json();
check("Guardar ficha con imagen de QR → 200", ok.status === 200 && okBody.qrImage === qrDataUri && okBody.accountType === "CORRIENTE");
const fromCashier = await fetch(`${B}/api/payments/payment-profile`, { headers: { cookie: CAJA } }).then((r) => r.json());
check("La caja ve la ficha actualizada + nombre del negocio", fromCashier.businessName === demo.name && fromCashier.qrImage === qrDataUri && fromCashier.holderId === "1710034065001");
check("Ficha desde la caja sin sesión → 401", (await fetch(`${B}/api/payments/payment-profile`)).status === 401);
await put(seeded); // restaurar

// ── 2. Cobro activo: coincidencia por monto exacto ──
const t0 = Date.now();
const charge = { id: t0, amount: 14.5, createdAt: t0, expiresAt: t0 + chargeLib.CHARGE_TTL_MS };
const iso = (ms: number) => new Date(ms).toISOString();
const avail = [
  { id: "viejo", amount: 14.5, receivedAt: iso(t0 - 5 * 60_000) }, // antes del cobro → no cuenta
  { id: "otro-monto", amount: 14.05, receivedAt: iso(t0 + 2_000) },
  { id: "match", amount: 14.5, receivedAt: iso(t0 + 20_000) },
];
check("Cobro $14,50: coincide solo el pago exacto llegado durante el cobro", chargeLib.findChargeMatch(charge, avail)?.id === "match");
check("Pago de $14,50 llegado 20 s ANTES del cobro también cuenta (margen 30 s)", chargeLib.findChargeMatch(charge, [{ id: "rapido", amount: 14.5, receivedAt: iso(t0 - 20_000) }])?.id === "rapido");
check("Sin pago exacto → sin coincidencia", chargeLib.findChargeMatch(charge, avail.slice(0, 2)) === null);
check("Temporizador 3:00 → 2:41", chargeLib.formatCountdown(charge.expiresAt - (t0 + 19_000)) === "2:41");
// Flujo real: llega por el webhook un pago de $14,50 y aparece en la lista de la caja
const sim = await fetch(`${B}/api/dev/simulate-email`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ organizationId: demo.id, scenario: "deuna", amount: 14.5, senderName: "Cliente Cobro Exacto" }),
}).then((r) => r.json());
const list = await fetch(`${B}/api/payments/available`, { headers: { cookie: CAJA } }).then((r) => r.json());
check("Pago real de $14,50 → coincidencia con el cobro activo de la caja", chargeLib.findChargeMatch({ ...charge, createdAt: Date.now() - 5_000 }, list.available)?.id === sim.webhook.body.notificationId);

// ── 3. PWA instalable ──
const manifest = await fetch(`${B}/manifest.webmanifest`).then((r) => r.json());
check("Manifest: standalone, start_url /cashier, colores", manifest.display === "standalone" && manifest.start_url.startsWith("/cashier") && manifest.theme_color === "#121a2e");
const sizes = manifest.icons.map((i: any) => `${i.sizes}:${i.purpose ?? "any"}`);
check("Manifest: íconos 192/512 + maskable + SVG", ["192x192:any", "512x512:any", "512x512:maskable", "any:any"].every((s) => sizes.includes(s)), sizes.join(" "));
for (const icon of manifest.icons.filter((i: any) => i.type === "image/png")) {
  const res = await fetch(B + icon.src);
  const buf = new Uint8Array(await res.arrayBuffer());
  const [w] = icon.sizes.split("x").map(Number);
  check(`Ícono ${icon.src} es PNG ${icon.sizes}`, res.status === 200 && isPng(buf) && pngSize(buf).w === w && pngSize(buf).h === w);
}
const html = await fetch(`${B}/cashier-pin`).then((r) => r.text());
check("HTML enlaza el manifest", /<link rel="manifest" href="\/manifest\.webmanifest"/.test(html));
check("HTML: theme-color, modo app y barra de estado iOS", html.includes('name="theme-color" content="#121a2e"') && html.includes('name="mobile-web-app-capable" content="yes"') && html.includes("apple-mobile-web-app-status-bar-style"));
check("HTML: meta de modo app sin duplicar", (html.match(/name="mobile-web-app-capable"/g) ?? []).length === 1);
// El orden de atributos del <link> lo decide Next: se busca la etiqueta y luego su href
const appleTag = html.match(/<link[^>]*rel="apple-touch-icon"[^>]*>/)?.[0] ?? "";
const appleHref = appleTag.match(/href="([^"]+)"/)?.[1];
const apple = appleHref ? new Uint8Array(await (await fetch(B + appleHref.replace(/&amp;/g, "&"))).arrayBuffer()) : new Uint8Array();
check("apple-touch-icon PNG 180×180", isPng(apple) && pngSize(apple).w === 180, appleHref ?? "sin link");
const sw = await fetch(`${B}/sw.js`);
check("Service worker /sw.js servido como JavaScript", sw.status === 200 && (sw.headers.get("content-type") ?? "").includes("javascript"));
check("Página offline disponible", (await fetch(`${B}/offline.html`)).status === 200);

// ── 4. Evidencia: la captura comprimida se guarda y solo el dueño la ve ──
const ext = (o: object) => ({ is_bank_receipt: true, bank_detected: "DEUNA", amount: 99.99, reference_number: "77700011", sender_name: "ESTAFADOR PRUEBA", date_time_string: null, transfer_type: "DIRECT_OR_IMMEDIATE", visual_tampering_suspected: true, tampering_reasons: ["Tipografía distinta en el monto"], ...o });
const upload = async (bytes: Uint8Array, type: string, demoPayload?: string, cookie = CAJA) => {
  const fd = new FormData();
  fd.append("image", new Blob([bytes as BlobPart], { type }), type === "image/webp" ? "c.webp" : "c.png");
  if (demoPayload) fd.append("demoPayload", demoPayload);
  const r = await fetch(`${B}/api/payments/verify-photo`, { method: "POST", body: fd, headers: { cookie } });
  return { status: r.status, body: await r.json() };
};
// a) PNG pequeño con datos de prueba embebidos
const fakePng = demoPng.insertPngText(demoPng.insertPngText(tinyPng, "salt", String(Math.random())), demoPng.DEMO_PNG_KEYWORD, demoPng.encodeDemoPayload(ext({})));
const u1 = await upload(fakePng, "image/png");
check("Captura falsa subida → NOT_FOUND_IN_BANK", u1.body?.result === "NOT_FOUND_IN_BANK", u1.body?.message);
const scan1 = await prisma.receiptScan.findUnique({ where: { id: u1.body.scanId } });
check("Escaneo guarda la captura como Data URI", typeof scan1?.imageDataUri === "string" && scan1.imageDataUri.startsWith("data:image/png;base64,"));
const img = await fetch(`${B}/api/owner/scans/${u1.body.scanId}/image`, { headers: { cookie: OWNER } });
const imgBytes = new Uint8Array(await img.arrayBuffer());
check("Dueño: 'Ver captura' devuelve la imagen exacta", img.status === 200 && img.headers.get("content-type") === "image/png" && Buffer.compare(Buffer.from(imgBytes), Buffer.from(fakePng)) === 0);
check("Captura: cabecera nosniff", img.headers.get("x-content-type-options") === "nosniff");
check("Captura sin sesión → 401", (await fetch(`${B}/api/owner/scans/${u1.body.scanId}/image`)).status === 401);
// b) Imagen comprimida (WEBP) sin chunk + datos de prueba en campo aparte (lo que hace la caja real)
const webpBytes = Uint8Array.from(Buffer.from("UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA", "base64"));
const u2 = await upload(webpBytes, "image/webp", demoPng.encodeDemoPayload(ext({ reference_number: "77700022", amount: 55.55 })));
const scan2 = await prisma.receiptScan.findUnique({ where: { id: u2.body.scanId ?? "" } });
check("WEBP comprimido + demoPayload → procesado y evidencia image/webp", u2.body?.result === "NOT_FOUND_IN_BANK" && scan2?.imageDataUri?.startsWith("data:image/webp;base64,") && scan2.extractedReference === "77700022");
// c) Imagen > 200 KB: se verifica igual, pero no se guarda como evidencia
const padded = demoPng.insertPngText(fakePng, "relleno", "x".repeat(260_000));
const u3 = await upload(padded, "image/png", demoPng.encodeDemoPayload(ext({ reference_number: "77700033" })));
const scan3 = await prisma.receiptScan.findUnique({ where: { id: u3.body.scanId ?? "" } });
check("Imagen de 260 KB → se verifica pero no se guarda (límite 200 KB)", u3.status === 200 && scan3 && scan3.imageDataUri === null);
check("Sin evidencia → 'Ver captura' responde 404", (await fetch(`${B}/api/owner/scans/${u3.body.scanId}/image`, { headers: { cookie: OWNER } })).status === 404);

// ── 5. Simulador multi-negocio (negocio temporal) ──
const stamp = Date.now().toString(36);
const temp = await prisma.organization.create({
  data: {
    name: `Minimarket Prueba ${stamp}`,
    storeCode: `e2e-${stamp}`,
    ownerEmail: `e2e-${stamp}@example.com`,
    inboundEmailAlias: `e2e-${stamp}-abc123@${env.INBOUND_EMAIL_DOMAIN}`,
    terminals: { create: [{ name: "Caja Única", kind: "CAJA", accessPinHash: "scrypt$00$00" }, { name: "Moto Express", kind: "MOTORIZADO", accessPinHash: "scrypt$00$01" }] },
  },
  include: { terminals: { orderBy: { createdAt: "asc" } } },
});
try {
  const simHtml = await fetch(`${B}/dev/simulator`).then((r) => r.text());
  // (el nombre del demo lleva "&", que en HTML viaja como &amp;: se compara por código de tienda)
  check("Simulador lista el negocio nuevo y el demo", simHtml.includes(temp.name) && simHtml.includes(temp.storeCode) && simHtml.includes(demo.storeCode));
  check("Simulador incluye las terminales del negocio nuevo", simHtml.includes("Moto Express") && simHtml.includes("Caja Única"));
  check("Otro dueño no puede ver capturas del demo → 404", (await fetch(`${B}/api/owner/scans/${u1.body.scanId}/image`, { headers: { cookie: ownerCookie(temp) } })).status === 404);

  const tempTerminal = temp.terminals[1];
  const ac = new AbortController();
  const events: any[] = [];
  const listen = (cookie: string, sink: any[]) =>
    fetch(`${B}/api/realtime/stream`, { headers: { cookie }, signal: ac.signal })
      .then(async (r) => {
        const reader = r.body!.getReader();
        const dec = new TextDecoder();
        let buf = "";
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += dec.decode(value);
          for (const m of buf.matchAll(/event: payments\ndata: (.+)\n/g)) sink.push(JSON.parse(m[1]));
          buf = buf.slice(buf.lastIndexOf("\n\n") + 2);
        }
      })
      .catch(() => {});
  const demoEvents: any[] = [];
  const s1 = listen(terminalCookie(temp.id, tempTerminal.id), events);
  const s2 = listen(CAJA, demoEvents);
  await new Promise((r) => setTimeout(r, 1200));
  const mail = await fetch(`${B}/api/dev/simulate-email`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ organizationId: temp.id, scenario: "guayaquil", amount: 33.1 }),
  }).then((r) => r.json());
  const created = await prisma.bankNotification.findUnique({ where: { id: mail.webhook?.body?.notificationId ?? "" } });
  check("Correo simulado al negocio nuevo → pago en ese negocio", created?.organizationId === temp.id);
  const scan = await fetch(`${B}/api/dev/simulate-scan`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ terminalId: tempTerminal.id, extraction: ext({ reference_number: "1", amount: 1.23 }) }),
  }).then((r) => r.json());
  await new Promise((r) => setTimeout(r, 900));
  ac.abort();
  await Promise.all([s1, s2]);
  const live = events.find((e) => e.event?.type === "scan.completed" && e.event.id === scan.scanId);
  check("Ataque en vivo llega a la terminal elegida del negocio nuevo", !!live && live.event.terminalId === tempTerminal.id);
  check("El demo NO recibe eventos del otro negocio", !demoEvents.some((e) => e.orgId === temp.id));
} finally {
  const w = { organizationId: temp.id };
  await prisma.$transaction([
    prisma.receiptScan.deleteMany({ where: w }),
    prisma.inboundEmailLog.deleteMany({ where: w }),
    prisma.bankNotification.deleteMany({ where: w }),
    prisma.shiftClose.deleteMany({ where: w }),
    prisma.cashierTerminal.deleteMany({ where: w }),
    prisma.organization.delete({ where: { id: temp.id } }),
  ]);
}
check("Negocio temporal eliminado", !(await prisma.organization.findUnique({ where: { id: temp.id } })));

await prisma.$disconnect();
console.log(fails ? `\n${fails} FALLAS` : "\nTODO OK");
process.exit(fails ? 1 : 0);
