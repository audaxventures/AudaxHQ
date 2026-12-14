import { sql } from "@/lib/db";
import { mapInvoice } from "@/lib/data/clients";
import type { ClientType, EntityColor, Invoice, InvoiceStatus } from "@/lib/types";

/**
 * A billing work item — a row of the `invoices` table, presented as "a piece
 * of billable work for a client" — joined with just enough of its client to
 * group and label it on the cross-client Billing page.
 */
export interface WorkItem extends Invoice {
  clientName: string;
  clientType: ClientType;
  clientColor: EntityColor | null;
  /** The client's default hourly rate, used to prefill the edit form. */
  clientHourlyRate: string | null;
}

/**
 * Work items in any of `statuses`, across every client. Unbilled work is
 * ordered oldest-first (what's been waiting longest comes first); billed
 * work newest-first, capped by `limit` since it's history rather than a
 * to-do list.
 */
export async function listWorkItems(
  businessId: string,
  statuses: InvoiceStatus[],
  options: { limit?: number } = {}
): Promise<WorkItem[]> {
  const billedView = statuses.every((s) => s === "INVOICED" || s === "PAID");
  const rows = await sql`
    select
      i.*, wt.name as work_type_name,
      c.company_name as client_name, c.type as client_type, c.color as client_color,
      c.hourly_rate as client_hourly_rate
    from invoices i
    join clients c on c.id = i.client_id
    left join work_types wt on wt.id = i.work_type_id
    where i.business_id = ${businessId}
      and i.status = any(${statuses}::invoice_status[])
    order by
      case when ${billedView}::boolean then coalesce(i.invoiced_date, i.created_at::date) end desc nulls last,
      case when not ${billedView}::boolean then i.created_at end asc,
      c.company_name asc
    limit ${options.limit ?? 500}
  `;
  return rows.map((r) => {
    const row = r as Record<string, unknown>;
    return {
      ...mapInvoice(row),
      clientName: row.client_name as string,
      clientType: row.client_type as ClientType,
      clientColor: (row.client_color as EntityColor | null) ?? null,
      clientHourlyRate: (row.client_hourly_rate as string | null) ?? null,
    };
  });
}

export interface BillingSummary {
  /** Total $ of work marked Ready to invoice — the "you need to bill this" reminder figure. */
  readyTotal: number;
  readyCount: number;
  /** Distinct clients with at least one Ready to invoice item. */
  readyClientCount: number;
  /** Total $ of work still In progress (what's been logged so far for hourly items, the agreed fee for project items). */
  inProgressTotal: number;
  inProgressCount: number;
}

export async function getBillingSummary(businessId: string): Promise<BillingSummary> {
  const rows = await sql`
    select
      coalesce(sum(amount) filter (where status = 'READY_TO_INVOICE'), 0) as ready_total,
      count(*) filter (where status = 'READY_TO_INVOICE')::int as ready_count,
      count(distinct client_id) filter (where status = 'READY_TO_INVOICE')::int as ready_client_count,
      coalesce(sum(amount) filter (where status = 'NOT_INVOICED'), 0) as in_progress_total,
      count(*) filter (where status = 'NOT_INVOICED')::int as in_progress_count
    from invoices
    where business_id = ${businessId}
  `;
  const row = rows[0] as Record<string, unknown>;
  return {
    readyTotal: Number(row.ready_total),
    readyCount: Number(row.ready_count),
    readyClientCount: Number(row.ready_client_count),
    inProgressTotal: Number(row.in_progress_total),
    inProgressCount: Number(row.in_progress_count),
  };
}
