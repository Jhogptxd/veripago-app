import { PrismaClient } from "@prisma/client";
import { DEMO, seedDemo } from "../src/lib/dev/seed-data";

const prisma = new PrismaClient();

async function main() {
  const { org, terminals } = await seedDemo(prisma);
  console.log("✔ Negocio demo:", org.name);
  console.log("  Dueño:", DEMO.ownerEmail, "· contraseña demo:", process.env.DEMO_OWNER_PASSWORD || "demo1234");
  console.log("  Código de tienda:", org.storeCode);
  console.log("  Alias de correo:", org.inboundEmailAlias);
  terminals.forEach((t, i) => console.log(`  ${t.kind === "MOTORIZADO" ? "Motorizado" : "Caja"}: ${t.name} · PIN ${DEMO.terminals[i].pin}`));
  console.log("  5 notificaciones bancarias simuladas (3 disponibles, 2 reclamadas)");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
