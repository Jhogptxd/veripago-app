/* eslint-disable @typescript-eslint/no-explicit-any -- script E2E sobre JSON sin tipar */
// E2E fase final: SuperAdmin + suscripciones, verificación por últimos dígitos, demo /demo y rate limiting.
// Uso: npx tsx tests/e2e/saas-admin-security.mts (servidor en :3000)
// Opcional: VERIPAGO_PROD_URL=http://localhost:3100 para verificar la protección del simulador en `next start`.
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
const sub = await imp("src/lib/subscription.ts");
const access = await imp("src/lib/dev/access.ts");

const env = Object.fromEntries(
  fs.readFileSync(".env", "utf8").split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => {
    const i = l.indexOf("=");
    return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, "")];
  }),
);
const B = "http://localhost:3000";
const ADMIN_EMAIL = env.SUPERADMIN_EMAIL || "admin@veripago.app";
const ADMIN_PASSWORD = env.SUPERADMIN_PASSWORD || "admin1234";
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
const DAY = 86_400_000;
const run = Date.now().toString(36);
// IPs de documentación (RFC 5737) únicas por corrida: el rate limit no choca con otras pruebas
const ip = (n: number) => `198.51.${(Date.now() >> 8) % 250}.${n}`;
const json = (body: unknown, extra: Record<string, string> = {}) => ({ method: "POST", headers: { "Content-Type": "application/json", ...extra }, body: JSON.stringify(body) });

const demo = await prisma.organization.findUnique({ where: { storeCode: "demo-comercio" }, include: { terminals: { orderBy: { createdAt: "asc" } } } });
const [caja, caja2] = demo.terminals;
const OWNER = `vp_owner=${sign({ kind: "owner", orgId: demo.id, email: demo.ownerEmail, exp })}`;
const CAJA = `vp_terminal=${sign({ kind: "terminal", orgId: demo.id, terminalId: caja.id, shiftStartedAt: Date.now(), exp })}`;
const CAJA2 = `vp_terminal=${sign({ kind: "terminal", orgId: demo.id, terminalId: caja2.id, shiftStartedAt: Date.now(), exp })}`;
const ADMIN = `vp_admin=${sign({ kind: "admin", email: ADMIN_EMAIL, exp })}`;

// ── 1. Reglas de suscripción (unidad) ──
const now = new Date();
const st = (o: object) => sub.subscriptionState({ subscriptionStatus: "TRIAL_ACTIVE", trialEndsAt: now, currentPeriodEndsAt: null, ...o }, now);
check("Prueba vigente → no bloquea", !st({ trialEndsAt: new Date(+now + 3 * DAY) }).blocked && st({ trialEndsAt: new Date(+now + 3 * DAY) }).daysLeft === 3);
check("Prueba vencida → TRIAL_EXPIRED bloquea", st({ trialEndsAt: new Date(+now - DAY) }).status === "TRIAL_EXPIRED" && st({ trialEndsAt: new Date(+now - DAY) }).blocked);
check("Mes pagado vigente → ACTIVE", st({ subscriptionStatus: "ACTIVE", currentPeriodEndsAt: new Date(+now + 10 * DAY) }).status === "ACTIVE");
check("Mes vencido hace 2 días → PAST_DUE en gracia (no bloquea)", (() => { const s = st({ subscriptionStatus: "ACTIVE", currentPeriodEndsAt: new Date(+now - 2 * DAY) }); return s.status === "PAST_DUE" && !s.blocked; })());
check("Mes vencido hace 6 días → PAST_DUE bloqueado (gracia 5 días)", st({ subscriptionStatus: "ACTIVE", currentPeriodEndsAt: new Date(+now - 6 * DAY) }).blocked);
check("SUSPENDED → bloquea", st({ subscriptionStatus: "SUSPENDED", trialEndsAt: new Date(+now + 9 * DAY) }).blocked);
check("Precios: Emprende $9.99 · Negocio $24.99 · Cadena $59.00", sub.PLANS.EMPRENDE.priceCents === 999 && sub.PLANS.NEGOCIO.priceCents === 2499 && sub.PLANS.CADENA.priceCents === 5900);
check("Simulador: abierto en desarrollo", access.simulatorAccessAllowed("development", false));
check("Simulador: cerrado en producción sin SuperAdmin", !access.simulatorAccessAllowed("production", false));
check("Simulador: abierto en producción con SuperAdmin", access.simulatorAccessAllowed("production", true));

// ── 2. Panel SuperAdmin ──
const badAdmin = await fetch(`${B}/api/admin/login`, json({ email: ADMIN_EMAIL, password: "incorrecta" }, { "x-forwarded-for": ip(10) }));
check("Login SuperAdmin con contraseña errada → 401", badAdmin.status === 401);
const goodAdmin = await fetch(`${B}/api/admin/login`, json({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }, { "x-forwarded-for": ip(11) }));
check("Login SuperAdmin correcto → 200 + cookie httpOnly", goodAdmin.status === 200 && /vp_admin=.+HttpOnly/i.test(goodAdmin.headers.get("set-cookie") ?? ""));
const adminNoSession = await fetch(`${B}/admin`, { redirect: "manual" });
check("/admin sin sesión → redirige a /admin/login", [302, 303, 307, 308].includes(adminNoSession.status) && (adminNoSession.headers.get("location") ?? "").includes("/admin/login"));
const adminHtml = await fetch(`${B}/admin`, { headers: { cookie: ADMIN } }).then((r) => r.text());
check("/admin con sesión: métricas y tabla de negocios", adminHtml.includes("Panel maestro") && adminHtml.includes("MRR estimado") && adminHtml.includes("demo-comercio"));
check("/admin: botones de facturación en 1 clic", adminHtml.includes("Activar mes pagado") && adminHtml.includes("+7 días prueba") && adminHtml.includes("Suspender"));
check("Métricas sin sesión → 401", (await fetch(`${B}/api/admin/metrics`)).status === 401);
check("Métricas con sesión de DUEÑO → 401", (await fetch(`${B}/api/admin/metrics`, { headers: { cookie: OWNER } })).status === 401);
const metrics = await fetch(`${B}/api/admin/metrics`, { headers: { cookie: ADMIN } }).then((r) => r.json());
const realCount = await prisma.organization.count({ where: { isSandbox: false } });
check("Métricas: negocios reales (sin sandbox), MRR, pagos y estafas", metrics.businesses === realCount && typeof metrics.mrrCents === "number" && typeof metrics.paymentsProcessed?.amount === "number" && typeof metrics.fraudBlocked?.total === "number", JSON.stringify({ b: metrics.businesses, mrr: metrics.mrrCents }));
check("MRR incluye al demo con plan Negocio ($24.99)", metrics.mrrCents >= 2499);
const action = (body: object, cookie = ADMIN, id = demo.id) => fetch(`${B}/api/admin/organizations/${id}`, json(body, { cookie }));
check("Acción de admin con sesión de dueño → 401", (await action({ action: "suspend" }, OWNER)).status === 401);
check("Acción inválida → 400", (await action({ action: "borrar_todo" })).status === 400);
check("Negocio inexistente → 404", (await action({ action: "suspend" }, ADMIN, "no-existe")).status === 404);

// ── 3. Suspender / reactivar / prueba vencida ──
const setPlan = await action({ action: "set_plan", plan: "CADENA" }).then((r) => r.json());
check("Cambiar plan a Cadena → $59.00/mes", setPlan.plan === "CADENA" && setPlan.monthlyPriceCents === 5900);
const susp = await action({ action: "suspend" }).then((r) => r.json());
check("Suspender → SUSPENDED", susp.subscriptionStatus === "SUSPENDED" && susp.effective.blocked);
const cashierApi = (p: string, body?: object, cookie = CAJA) => fetch(`${B}${p}`, body ? json(body, { cookie }) : { headers: { cookie } });
const lst = await cashierApi("/api/payments/available");
const lstBody = await lst.json();
check("Suspendido: lista de pagos → 402 con enlace de soporte", lst.status === 402 && lstBody.error === "subscription_blocked" && lstBody.supportUrl.startsWith("https://wa.me/"));
const anyAvail = await prisma.bankNotification.findFirst({ where: { organizationId: demo.id, status: "AVAILABLE" } });
check("Suspendido: reclamar → 402", (await cashierApi("/api/payments/claim", { notificationId: anyAvail.id })).status === 402);
check("Suspendido: buscar por dígitos → 402", (await cashierApi("/api/payments/lookup", { digits: "1234", amount: 1 })).status === 402);
const fd = new FormData();
fd.append("image", new Blob([new Uint8Array([1, 2, 3])], { type: "image/png" }), "x.png");
check("Suspendido: escanear foto → 402", (await fetch(`${B}/api/payments/verify-photo`, { method: "POST", body: fd, headers: { cookie: CAJA } })).status === 402);
const blockedCashier = await fetch(`${B}/cashier`, { headers: { cookie: CAJA } }).then((r) => r.text());
check("/cashier suspendido: pantalla de bloqueo con WhatsApp de soporte", blockedCashier.includes("Servicio suspendido") && blockedCashier.includes("Renovar plan por WhatsApp") && blockedCashier.includes("wa.me"));
const ownerBlocked = await fetch(`${B}/owner`, { headers: { cookie: OWNER } }).then((r) => r.text());
check("/owner suspendido: banner de renovación", ownerBlocked.includes("Servicio suspendido") && ownerBlocked.includes("Renovar por WhatsApp"));
const react = await action({ action: "reactivate" }).then((r) => r.json());
check("Reactivar → vuelve a ACTIVE y la caja funciona", react.subscriptionStatus === "ACTIVE" && (await cashierApi("/api/payments/available")).status === 200);

// Negocio en prueba real: sin mes pagado previo
await prisma.organization.update({
  where: { id: demo.id },
  data: { subscriptionStatus: "TRIAL_ACTIVE", plan: "TRIAL", monthlyPriceCents: 0, currentPeriodEndsAt: null, trialEndsAt: new Date(Date.now() - DAY) },
});
const expired = await cashierApi("/api/payments/available");
check("Prueba vencida → 402 'Tu prueba gratis terminó'", expired.status === 402 && (await expired.json()).title === "Tu prueba gratis terminó");
const ext = await action({ action: "extend_trial", days: 7 }).then((r) => r.json());
check("+7 días de prueba → desbloquea por 7 días", ext.subscriptionStatus === "TRIAL_ACTIVE" && new Date(ext.trialEndsAt).getTime() > Date.now() + 6.9 * DAY && (await cashierApi("/api/payments/available")).status === 200);
const ownerTrial = await fetch(`${B}/owner`, { headers: { cookie: OWNER } }).then((r) => r.text());
check("/owner en prueba: banner con días restantes", /Prueba gratis: \d+ días restantes/.test(ownerTrial));
const month = await action({ action: "activate_month" }).then((r) => r.json());
const periodDays = (new Date(month.currentPeriodEndsAt).getTime() - Date.now()) / DAY;
check("Activar mes pagado → ACTIVE por 30 días (plan Emprende si venía de prueba)", month.subscriptionStatus === "ACTIVE" && periodDays > 29.9 && periodDays < 30.1 && month.plan === "EMPRENDE" && month.monthlyPriceCents === 999);
const month2 = await action({ action: "activate_month" }).then((r) => r.json());
check("Pagar otro mes por adelantado suma 30 días más", (new Date(month2.currentPeriodEndsAt).getTime() - Date.now()) / DAY > 59.9);
await action({ action: "set_plan", plan: "NEGOCIO" });

// ── 4. Verificar por últimos dígitos ──
const ref = `55${String(Date.now()).slice(-6)}`;
const amount = 23.45;
const mail = await fetch(`${B}/api/dev/simulate-email`, json({ organizationId: demo.id, scenario: "deuna", amount, senderName: "Cliente Digitos", reference: ref })).then((r) => r.json());
check("Pago de prueba recibido por el webhook", mail.webhook?.body?.status === "created", ref);
const last4 = ref.slice(-4);
const lookup = (body: object, cookie = CAJA, xff = ip(20)) => fetch(`${B}/api/payments/lookup`, json(body, { cookie, "x-forwarded-for": xff }));
const m1 = await lookup({ digits: last4, amount }).then((r) => r.json());
check("Últimos 4 dígitos + monto → MATCH_AVAILABLE", m1.kind === "MATCH_AVAILABLE" && m1.payment.referenceNumber === ref, m1.kind);
const m6 = await lookup({ digits: ref.slice(-6), amount }).then((r) => r.json());
check("Últimos 6 dígitos también funcionan", m6.kind === "MATCH_AVAILABLE");
const claim = await cashierApi("/api/payments/claim", { notificationId: m1.payment.id }).then((r) => r.json());
check("Reclamar la coincidencia en 1 toque", claim.ok === true && claim.payment.claimedByName === caja.name);
const again = await lookup({ digits: last4, amount }).then((r) => r.json());
check("Mismo comprobante otra vez → ALREADY_CLAIMED (pantalla roja)", again.kind === "RESULT" && again.result === "ALREADY_CLAIMED" && again.severity === "danger");
const mismatch = await lookup({ digits: last4, amount: 99.99 }).then((r) => r.json());
check("Dígitos correctos con otro monto → AMOUNT_MISMATCH", mismatch.result === "AMOUNT_MISMATCH" && mismatch.extractedAmount === 99.99);
let ghost = "";
for (let i = 0; i < 50 && !ghost; i++) {
  const g = String(Math.floor(100000 + Math.random() * 899999));
  if (!(await prisma.bankNotification.findFirst({ where: { referenceNumber: { endsWith: g } } }))) ghost = g;
}
const notFound = await lookup({ digits: ghost, amount: 10 }).then((r) => r.json());
check("Comprobante inexistente → NOT_FOUND_IN_BANK", notFound.result === "NOT_FOUND_IN_BANK");
check("Menos de 4 dígitos → 400", (await lookup({ digits: "123", amount: 1 })).status === 400);
const digitScans = await prisma.receiptScan.count({ where: { organizationId: demo.id, source: "DIGITS", createdAt: { gte: new Date(Date.now() - 60_000) } } });
check("Intentos por dígitos quedan como evidencia (source DIGITS)", digitScans >= 3, String(digitScans));

// ── 5. Rate limiting (429) ──
// a) Buscador por dígitos: 8 búsquedas sin resultado por minuto → 429
const digitIp = ip(30);
const codes: number[] = [];
for (let i = 0; i < 9; i++) codes.push((await lookup({ digits: ghost, amount: 1 + i }, CAJA2, digitIp)).status);
const blockedLookup = await lookup({ digits: last4, amount }, CAJA2, digitIp);
check("Dígitos: 8 fallos → la 9.ª búsqueda responde 429", codes.slice(0, 8).every((c) => c === 200) && codes[8] === 429, codes.join(","));
check("Dígitos bloqueado incluso para un comprobante real + Retry-After", blockedLookup.status === 429 && Number(blockedLookup.headers.get("retry-after")) > 0);
// b) PIN de caja: 5 intentos fallidos por minuto por IP + tienda
const pinIp = ip(40);
const pinLogin = (pin: string, xff = pinIp) => fetch(`${B}/api/cashier/login`, json({ storeCode: "demo-comercio", pin }, { "x-forwarded-for": xff }));
const pinCodes: number[] = [];
let lastBody: any = null;
for (let i = 0; i < 5; i++) {
  const r = await pinLogin("0000");
  pinCodes.push(r.status);
  lastBody = await r.json();
}
check("PIN: 4 fallos → 401 y el 5.º → 429", pinCodes.slice(0, 4).every((c) => c === 401) && pinCodes[4] === 429, pinCodes.join(","));
check("PIN: respuesta 429 con retryAfterSec", lastBody?.error === "rate_limited" && lastBody.retryAfterSec > 0);
const correctBlocked = await pinLogin("1234");
check("PIN correcto desde la IP bloqueada → sigue 429", correctBlocked.status === 429 && Number(correctBlocked.headers.get("retry-after")) > 0);
const otherIp = await pinLogin("1234", ip(41));
const otherBody = await otherIp.json();
check("PIN correcto desde otra IP → 200 e identifica la caja", otherIp.status === 200 && otherBody.terminal?.name === "Caja Principal" && /vp_terminal=/.test(otherIp.headers.get("set-cookie") ?? ""));
const firstFail = await (await pinLogin("9999", ip(42))).json();
check("PIN errado informa intentos restantes", /4 intentos restantes/.test(firstFail.message ?? ""), firstFail.message);
// c) Contraseña del dueño
const ownIp = ip(50);
const ownerLogin = (password: string, xff = ownIp) => fetch(`${B}/api/auth/login`, json({ email: demo.ownerEmail, password }, { "x-forwarded-for": xff }));
const ownCodes: number[] = [];
for (let i = 0; i < 5; i++) ownCodes.push((await ownerLogin("contraseña-mala")).status);
check("Dueño: 4 fallos → 401 y el 5.º → 429", ownCodes.slice(0, 4).every((c) => c === 401) && ownCodes[4] === 429, ownCodes.join(","));
check("Dueño: contraseña correcta bloqueada desde esa IP → 429", (await ownerLogin(env.DEMO_OWNER_PASSWORD || "demo1234")).status === 429);
check("Dueño: contraseña correcta desde otra IP → 200", (await ownerLogin(env.DEMO_OWNER_PASSWORD || "demo1234", ip(51))).status === 200);
// d) SuperAdmin
const admIp = ip(60);
const admCodes: number[] = [];
for (let i = 0; i < 5; i++) admCodes.push((await fetch(`${B}/api/admin/login`, json({ email: ADMIN_EMAIL, password: "x" }, { "x-forwarded-for": admIp }))).status);
check("SuperAdmin: 5.º intento fallido → 429", admCodes[4] === 429, admCodes.join(","));

// ── 6. Demo comercial /demo ──
const demoHtml = await fetch(`${B}/demo`).then((r) => r.text());
check("/demo pública con los 3 pasos y pantalla dividida", demoHtml.includes("Simular que un cliente te transfiere $15,00 por DeUna!") && demoHtml.includes("Tu cajero confirma el pago en 1 toque") && demoHtml.includes("Lo que hace tu cliente") && demoHtml.includes("Lo que ve y escucha tu cajero en vivo"));
const landing = await fetch(`${B}/`).then((r) => r.text());
check("Landing enlaza 'Probar Demo en Vivo' → /demo", landing.includes("Probar Demo en Vivo") && landing.includes('href="/demo"'));
const dIp = ip(70);
const demoCall = (body: object) => fetch(`${B}/api/demo`, json(body, { "x-forwarded-for": dIp }));
const p1 = await demoCall({ step: "pay" }).then((r) => r.json());
const sandbox = await prisma.organization.findUnique({ where: { storeCode: "demo-en-vivo" } });
const p1db = await prisma.bankNotification.findUnique({ where: { id: p1.payment?.id ?? "" } });
check("Paso 1: pago real de $15,00 por el parser de DeUna en el sandbox", p1.payment?.amount === 15 && p1.parser === "pichincha-deuna" && p1db?.organizationId === sandbox?.id && sandbox?.isSandbox === true);
check("Paso 1 aislado: no toca al negocio demo real", (await prisma.bankNotification.count({ where: { id: p1.payment.id, organizationId: demo.id } })) === 0);
const early = await demoCall({ step: "replay", notificationId: p1.payment.id });
check("Paso 3 antes del 2 → 409", early.status === 409);
const p2 = await demoCall({ step: "claim", notificationId: p1.payment.id }).then((r) => r.json());
check("Paso 2: reclamo en 1 toque → pantalla verde", p2.ok === true && p2.payment.status === "CLAIMED");
const p3 = await demoCall({ step: "replay", notificationId: p1.payment.id }).then((r) => r.json());
check("Paso 3: misma captura → ALREADY_CLAIMED (alarma roja)", p3.result === "ALREADY_CLAIMED" && p3.severity === "danger");
const p3b = await demoCall({ step: "edited", notificationId: p1.payment.id }).then((r) => r.json());
check("Paso 3: captura editada → AMOUNT_MISMATCH ($50 vs $15)", p3b.result === "AMOUNT_MISMATCH" && p3b.extractedAmount === 50);
check("Demo: id de otro negocio → 404", (await demoCall({ step: "claim", notificationId: anyAvail.id })).status === 404);
const m2 = await fetch(`${B}/api/admin/metrics`, { headers: { cookie: ADMIN } }).then((r) => r.json());
check("El sandbox de /demo no cuenta en las métricas del SuperAdmin", m2.businesses === (await prisma.organization.count({ where: { isSandbox: false } })));

// ── 7. Simulador ──
check("Simulador accesible en desarrollo", (await fetch(`${B}/dev/simulator`)).status === 200);
const PROD = process.env.VERIPAGO_PROD_URL;
if (PROD) {
  const s1 = await fetch(`${PROD}/dev/simulator`);
  const s2 = await fetch(`${PROD}/api/dev/state?organizationId=${demo.id}`);
  const s3 = await fetch(`${PROD}/dev/simulator`, { headers: { cookie: ADMIN } });
  const s4 = await fetch(`${PROD}/api/dev/state?organizationId=${demo.id}`, { headers: { cookie: ADMIN } });
  check("PRODUCCIÓN: /dev/simulator sin SuperAdmin → 404", s1.status === 404, String(s1.status));
  check("PRODUCCIÓN: /api/dev/* sin SuperAdmin → 404", s2.status === 404, String(s2.status));
  check("PRODUCCIÓN: /dev/simulator con SuperAdmin → 200", s3.status === 200, String(s3.status));
  check("PRODUCCIÓN: /api/dev/* con SuperAdmin → 200", s4.status === 200, String(s4.status));
}

// Limpieza de las claves de rate limit de esta corrida
await prisma.rateLimit.deleteMany({ where: { OR: [{ key: { contains: ip(0).split(".").slice(0, 3).join(".") } }, { key: { startsWith: `digits:${caja.id}` } }, { key: { startsWith: `digits:${caja2.id}` } }] } });
await prisma.$disconnect();
void run;
console.log(fails ? `\n${fails} FALLAS` : "\nTODO OK");
process.exit(fails ? 1 : 0);
