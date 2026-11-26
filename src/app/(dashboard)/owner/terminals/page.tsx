import { redirect } from "next/navigation";

// La gestión de cajas y motorizados vive ahora en el panel principal.
export default function TerminalsRedirect() {
  redirect("/owner#cajas");
}
