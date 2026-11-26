"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { authenticateAdmin } from "@/lib/auth/login";
import { clearSession, setAdminSession } from "@/lib/auth/session";
import { clientIp } from "@/lib/rate-limit";

export type AdminFormState = { error?: string } | undefined;

export async function adminLogin(_: AdminFormState, form: FormData): Promise<AdminFormState> {
  const auth = await authenticateAdmin({
    email: String(form.get("email") ?? ""),
    password: String(form.get("password") ?? ""),
    ip: clientIp(await headers()),
  });
  if (!auth.ok) return { error: auth.message };
  await setAdminSession(auth.email);
  redirect("/admin");
}

export async function adminLogout() {
  await clearSession("admin");
  redirect("/admin/login");
}
