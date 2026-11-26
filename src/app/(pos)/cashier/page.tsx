import { requireTerminal } from "@/lib/auth/session";
import { orgSubscription } from "@/lib/subscription-server";
import { SubscriptionBlocked } from "@/components/subscription-blocked";
import { logoutTerminal } from "@/app/(auth)/actions";
import { CashierMonitor } from "./cashier-monitor";

export const dynamic = "force-dynamic";

export default async function CashierPage() {
  const { terminal } = await requireTerminal();
  const { state, supportUrl } = await orgSubscription(terminal.organizationId);

  // Negocio suspendido o con prueba/mes vencido: la caja no puede reclamar ni escanear
  if (state.blocked) {
    return (
      <SubscriptionBlocked
        businessName={terminal.organization.name}
        terminalName={terminal.name}
        title={state.title}
        message={state.message}
        supportUrl={supportUrl}
        logoutAction={logoutTerminal}
      />
    );
  }

  return (
    <CashierMonitor
      orgId={terminal.organizationId}
      orgName={terminal.organization.name}
      terminalId={terminal.id}
      terminalKind={terminal.kind === "MOTORIZADO" ? "MOTORIZADO" : "CAJA"}
      terminalName={terminal.name}
    />
  );
}
