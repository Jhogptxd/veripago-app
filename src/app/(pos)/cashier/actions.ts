"use server";

import { redirect } from "next/navigation";
import { clearSession, getActiveTerminal } from "@/lib/auth/session";
import { recordShiftClose } from "@/lib/payments/shift-summary";
import { publish } from "@/lib/realtime/bus";

/** "Cerrar caja y salir": registra el cierre (si no se registró ya al enviarlo por WhatsApp) y cierra sesión. */
export async function closeShiftAndLogout(form: FormData) {
  const auth = await getActiveTerminal();
  if (auth && !form.get("recordedId")) {
    await recordShiftClose(auth.session.orgId, auth.terminal, "LOGOUT");
    await publish(auth.session.orgId, { type: "settings.updated" });
  }
  await clearSession("terminal");
  redirect("/cashier-pin");
}
