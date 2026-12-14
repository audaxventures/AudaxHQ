import { AvatarChip } from "@/components/ui/AvatarChip";
import { ClientStatusBadge } from "@/components/ui/Badge";
import { EntityListRow, EntityNameCell } from "@/components/ui/EntityList";
import { formatCurrency } from "@/lib/format";
import type { Client } from "@/lib/types";

export const CLIENT_LIST_COLUMNS = "sm:grid-cols-[minmax(0,2.2fr)_minmax(0,1.3fr)_minmax(0,1.2fr)_16px]";
export const CLIENT_LIST_COLUMNS_NO_BILLING = "sm:grid-cols-[minmax(0,2.2fr)_minmax(0,1.3fr)_16px]";

/**
 * One client on the Clients list: who they are, how they're engaged, and —
 * for the owner — the one billing signal worth acting on (work ready to
 * invoice). Status only shows when it isn't Active.
 */
export function ClientListRow({
  client,
  hideBilling = false,
}: {
  client: Client & { readyToInvoiceTotal: number };
  hideBilling?: boolean;
}) {
  const recurring = client.type === "RECURRING";
  return (
    <EntityListRow href={`/clients/${client.id}`} columns={hideBilling ? CLIENT_LIST_COLUMNS_NO_BILLING : CLIENT_LIST_COLUMNS}>
      <EntityNameCell
        chip={<AvatarChip name={client.companyName} color={client.color} logoUrl={client.logoUrl} className="h-9 w-9" />}
        name={client.companyName}
        contact={client.contactName}
        after={client.status !== "ACTIVE" ? <ClientStatusBadge status={client.status} /> : undefined}
      />
      <p className="pl-12 text-xs text-navy-600 sm:pl-0 sm:text-sm">
        {recurring ? "Recurring" : "Project"}
        {recurring && !hideBilling && Number(client.rate) > 0 && (
          <span className="text-navy-400"> · {formatCurrency(client.rate)}/mo</span>
        )}
      </p>
      {!hideBilling && (
        <div className="sm:text-right">
          {client.readyToInvoiceTotal > 0 && (
            <span className="inline-flex rounded-full bg-burnt-100 px-2.5 py-0.5 text-xs font-semibold text-burnt-700 tabular-nums">
              {formatCurrency(client.readyToInvoiceTotal)} ready to invoice
            </span>
          )}
        </div>
      )}
    </EntityListRow>
  );
}
