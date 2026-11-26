import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth/session";
import { platformMetrics } from "@/lib/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  if (!(await getAdminSession())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  return NextResponse.json(await platformMetrics());
}
