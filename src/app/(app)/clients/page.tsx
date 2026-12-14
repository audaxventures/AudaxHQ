import { PageHeader } from "@/components/ui/PageHeader";
import { LinkButton } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { ClientFilterBar } from "@/components/clients/ClientFilterBar";
import { CLIENT_LIST_COLUMNS, CLIENT_LIST_COLUMNS_NO_BILLING, ClientListRow } from "@/components/clients/ClientListRow";
import { EntityList } from "@/components/ui/EntityList";
import { listClients } from "@/lib/data/clients";
import { accessibleClientIdsFor } from "@/lib/data/clientAccess";
import { requireCurrentUser } from "@/lib/currentUser";
import type { ClientStatus, ClientType } from "@/lib/types";
import { Plus, Users } from "lucide-react";

export default async function ClientsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; type?: string; q?: string }>;
}) {
  const { status: statusParam, type, q } = await searchParams;
  // Default to active clients; "ALL" shows every status.
  const status = statusParam ?? "ACTIVE";

  const user = await requireCurrentUser();
  const isTeamMember = user.role === "TEAM_MEMBER";
  const accessibleClientIds = await accessibleClientIdsFor(user);

  const clients = await listClients(user.businessId, {
    status: status === "ALL" ? undefined : (status as ClientStatus),
    type: type as ClientType | undefined,
    accessibleClientIds,
    search: q,
  });

  return (
    <div>
      <PageHeader
        icon={Users}
        tone="slate"
        eyebrow="Clients"
        title="Clients"
        description="Everyone you're actively doing business with"
        action={
          <LinkButton href="/clients/new">
            <Plus size={16} /> New client
          </LinkButton>
        }
      />
      <ClientFilterBar status={status} statusParam={statusParam} type={type} q={q} />
      {clients.length === 0 ? (
        <EmptyState
          title={q ? `No clients match “${q}”` : "No clients match these filters"}
          description="Try a different search or filter, or add a new client."
          action={<LinkButton href="/clients/new">Add a client</LinkButton>}
        />
      ) : (
        <EntityList
          columns={isTeamMember ? CLIENT_LIST_COLUMNS_NO_BILLING : CLIENT_LIST_COLUMNS}
          labels={isTeamMember ? [{ text: "Client" }, { text: "Engagement" }] : [{ text: "Client" }, { text: "Engagement" }, { text: "Billing", right: true }]}
          count={clients.length}
          noun={["client", "clients"]}
        >
          {clients.map((client) => (
            <ClientListRow key={client.id} client={client} hideBilling={isTeamMember} />
          ))}
        </EntityList>
      )}
    </div>
  );
}
