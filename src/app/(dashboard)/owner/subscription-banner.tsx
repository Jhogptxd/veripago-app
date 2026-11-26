import { CalendarClock, Lock, MessageCircle, Sparkles } from "lucide-react";
import { orgSubscription } from "@/lib/subscription-server";
import { PLANS } from "@/lib/subscription";
import { formatDateTimeEC } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Banner de suscripción en el panel del dueño (prueba, pago pendiente, suspendido). */
export async function SubscriptionBanner({ orgId }: { orgId: string }) {
  const { org, state, supportUrl } = await orgSubscription(orgId);
  if (state.status === "ACTIVE") return null;

  const tone = state.blocked ? "danger" : state.status === "PAST_DUE" ? "warn" : "info";
  const Icon = state.blocked ? Lock : state.status === "TRIAL_ACTIVE" ? Sparkles : CalendarClock;
  return (
    <div
      role="status"
      className={cn(
        "flex flex-wrap items-center gap-4 rounded-2xl border-2 p-5",
        tone === "danger" && "border-danger bg-danger-soft",
        tone === "warn" && "border-warn bg-warn-soft",
        tone === "info" && "border-sky-300 bg-sky-50",
      )}
    >
      <Icon className={cn("size-8 shrink-0", tone === "danger" ? "text-danger" : tone === "warn" ? "text-amber-600" : "text-sky-600")} />
      <div className="min-w-0 flex-1">
        <p className="text-lg font-extrabold">{state.title}</p>
        <p className="text-sm text-muted-foreground">
          {state.blocked ? "Tus cajas no pueden reclamar ni escanear pagos hasta que renueves. " : ""}
          {state.message}
          {state.endsAt && !state.blocked ? ` (hasta ${formatDateTimeEC(state.endsAt)})` : ""}
          {" "}Plan actual: <b>{PLANS[org.plan].label}</b>.
        </p>
      </div>
      <a
        href={supportUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-2 rounded-xl bg-[#25D366] px-4 py-2.5 text-sm font-extrabold text-[#0b2e17]"
      >
        <MessageCircle className="size-4" /> {state.status === "TRIAL_ACTIVE" ? "Elegir mi plan" : "Renovar por WhatsApp"}
      </a>
    </div>
  );
}
