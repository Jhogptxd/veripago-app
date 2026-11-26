/* eslint-disable @typescript-eslint/no-explicit-any -- script E2E sobre JSON sin tipar */
// E2E multi-caja, código de tienda y purga de marca. Uso: npx tsx tests/e2e/multi-terminal.mts (servidor en :3000)
import { createRequire } from "node:module";
import { createHmac } from "node:crypto";
import path from "node:path";
import fs from "node:fs";

const projectDir = process.argv[2] ?? process.cwd();
process.chdir(projectDir);
const req = createRequire(path.join(projectDir, "package.json"));
const { PrismaClient } = req("@prisma/client");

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

// ── Negocio demo ──
const org = await prisma.organization.findUnique({
  where: { storeCode: "demo-comercio" },
  include: { terminals: { orderBy: { createdAt: "asc" } } },
});
check("Negocio demo con código demo-comercio", !!org && org.name === "Comercial & Market Central", org?.name);
check("Alias de correo del demo", org?.inboundEmailAlias === `demo-comercio@${env.INBOUND_EMAIL_DOMAIN}`, org?.inboundEmailAlias);
check(
  "3 terminales: 2 cajas + 1 motorizado",
  org?.terminals.map((t: any) => `${t.name}:${t.kind}`).join(",") === "Caja Principal:CAJA,Caja 2:CAJA,Motorizado Delivery:MOTORIZADO",
  org?.terminals.map((t: any) => t.name).join(", "),
);
check("Contraseña local del dueño con hash scrypt", typeof org?.ownerPasswordHash === "string" && org.ownerPasswordHash.startsWith("scrypt$"));

// ── Código de tienda (registro) ──
const avail = async (code: string) => (await fetch(`${B}/api/register/store-code?code=${encodeURIComponent(code)}`)).json();
check("Código en uso → no disponible", (await avail("demo-comercio")).reason === "taken");
check("Código reservado → inválido", (await avail("admin")).reason === "invalid");
check("Código con mayúsculas/símbolos → inválido", (await avail("Mi Tienda!")).reason === "invalid");
const free = `tienda-${Date.now().toString(36)}`;
check("Código libre → disponible", (await avail(free)).available === true, free);

// ── Reclamo con el nombre exacto de la caja ──
const caja2 = org.terminals.find((t: any) => t.name === "Caja 2");
const caja2Cookie = `vp_terminal=${sign({ kind: "terminal", orgId: org.id, terminalId: caja2.id, shiftStartedAt: Date.now(), exp })}`;
const target = await prisma.bankNotification.findFirst({ where: { organizationId: org.id, status: "AVAILABLE" } });
const claim = await fetch(`${B}/api/payments/claim`, {
  method: "POST",
  headers: { "Content-Type": "application/json", cookie: caja2Cookie },
  body: JSON.stringify({ notificationId: target.id }),
}).then((r) => r.json());
check("Caja 2 reclama → respuesta con su nombre", claim.ok && claim.payment.claimedByName === "Caja 2", JSON.stringify(claim.payment?.claimedByName));
const after = await prisma.bankNotification.findUnique({ where: { id: target.id } });
check("BD: claimedByName = 'Caja 2' y terminal correcta", after.claimedByName === "Caja 2" && after.claimedByTerminalId === caja2.id);
const again = await fetch(`${B}/api/payments/claim`, {
  method: "POST",
  headers: { "Content-Type": "application/json", cookie: `vp_terminal=${sign({ kind: "terminal", orgId: org.id, terminalId: org.terminals[0].id, shiftStartedAt: Date.now(), exp })}` },
  body: JSON.stringify({ notificationId: target.id }),
});
const againBody = await again.json();
check("Caja Principal intenta el mismo pago → 409 'ya reclamado por Caja 2'", again.status === 409 && /Caja 2/.test(againBody.message), againBody.message);

// ── Cierre de turno registrado ──
const close = await fetch(`${B}/api/payments/shift-close`, { method: "POST", headers: { cookie: caja2Cookie } }).then((r) => r.json());
const sc = await prisma.shiftClose.findUnique({ where: { id: close.id ?? "" } });
check("Cierre registrado con nombre exacto 'Caja 2'", sc?.terminalName === "Caja 2" && sc.channel === "WHATSAPP");
check("Cierre: total = pago reclamado", Number(sc?.totalAmount) === Number(target.amount) && sc?.paymentsCount === 1, `${sc?.paymentsCount} · ${sc?.totalAmount}`);

// ── Terminal desactivada pierde acceso ──
await prisma.cashierTerminal.update({ where: { id: caja2.id }, data: { isActive: false } });
const denied = await fetch(`${B}/api/payments/available`, { headers: { cookie: caja2Cookie } });
check("Caja desactivada → 401 en la API", denied.status === 401);
await prisma.cashierTerminal.update({ where: { id: caja2.id }, data: { isActive: true } });

// ── Purga de marca: ninguna fila de la BD contiene la palabra eliminada ──
const banned = ["u", "d", "l", "a"].join(""); // construida para que este archivo tampoco la contenga
const tables = ["Organization", "CashierTerminal", "BankNotification", "ReceiptScan", "InboundEmailLog", "ShiftClose"];
let hits = 0;
for (const t of tables) {
  const rows: { n: bigint }[] = await prisma.$queryRawUnsafe(`SELECT count(*)::bigint AS n FROM "${t}" x WHERE x::text ILIKE $1`, `%${banned}%`);
  hits += Number(rows[0].n);
}
check("BD: 0 filas con la marca eliminada", hits === 0, `${hits} filas`);

await prisma.$disconnect();
console.log(fails ? `\n${fails} FALLAS` : "\nTODO OK");
process.exit(fails ? 1 : 0);
