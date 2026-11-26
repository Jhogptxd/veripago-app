import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { config } from "@/lib/env";
import { prisma } from "@/lib/prisma";
import { DEMO } from "@/lib/dev/seed-data";
import { Simulator } from "./simulator";
import { canUseSimulator } from "@/lib/dev/guard";

export const metadata: Metadata = { title: "Simulador local" };
export const dynamic = "force-dynamic";

export default async function SimulatorPage() {
  // En producción: solo con sesión de SuperAdmin
  if (!(await canUseSimulator())) notFound();
  // Todos los negocios registrados (incluidos los creados en /register) con sus cajas/motorizados activos
  const orgs = await prisma.organization.findMany({
    select: {
      id: true,
      name: true,
      storeCode: true,
      inboundEmailAlias: true,
      terminals: { where: { isActive: true }, select: { id: true, name: true, kind: true }, orderBy: { createdAt: "asc" } },
    },
    orderBy: { createdAt: "asc" },
  });
  const demo = orgs.find((o) => o.storeCode === DEMO.storeCode);
  return (
    <Simulator
      orgs={orgs.map((o) => ({ id: o.id, name: o.name, alias: o.inboundEmailAlias, storeCode: o.storeCode, terminals: o.terminals }))}
      defaultOrgId={demo?.id ?? null}
      anthropicConfigured={config.anthropicConfigured}
    />
  );
}
