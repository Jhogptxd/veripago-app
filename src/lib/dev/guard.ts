import "server-only";
import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth/session";
import { simulatorAccessAllowed } from "./access";

export async function canUseSimulator(): Promise<boolean> {
  if (simulatorAccessAllowed(process.env.NODE_ENV, false)) return true;
  return simulatorAccessAllowed(process.env.NODE_ENV, !!(await getAdminSession()));
}

/** /api/dev/*: en producción responden 404 salvo con sesión de SuperAdmin (no revelan que existen). */
export async function devGuard(): Promise<NextResponse | null> {
  if (await canUseSimulator()) return null;
  return NextResponse.json({ error: "not_found" }, { status: 404 });
}
