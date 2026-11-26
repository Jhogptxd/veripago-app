import { redirect } from "next/navigation";

// Atajo: /dashboard → panel del dueño
export default function DashboardRedirect() {
  redirect("/owner");
}
