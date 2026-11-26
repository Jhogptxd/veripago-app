import { redirect } from "next/navigation";

// Alias del nombre usado en el blueprint (Fase 2).
export default function EmailSimulatorRedirect() {
  redirect("/dev/simulator");
}
