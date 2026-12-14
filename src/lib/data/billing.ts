import { sql } from "@/lib/db";
import { companyLogoUrl } from "@/lib/companyLogo";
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
  /** The client's uploaded logo, if any — shown in place of the initials chip. */
  clientLogoUrl: string | null;
  /** The client's default hourly rate, used to prefill the edit form. */
  clientHourlyRate: string | null;
}

/**
 * Work items in any of `statuses`, across every client. Unbilled work is
 * ordered by how long it's been in its current status, longest first; billed
 * work newest-first, capped by `limit` since it's history rather than a
 * to-do list.
 *
 * Monthly retainer entries (the ones auto-created for recurring clients,
 * marked by `period_month`) are left out of unbilled views — they aren't
 * work in progress, and have their own "Monthly retainers" list (see
 * listRetainers). Billed views include them, as invoicing history.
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
      (select count(*) from time_entries t where t.invoice_id = i.id)::int as time_entry_count,
      c.company_name as client_name, c.type as client_type, c.color as client_color, c.logo_path as client_logo_path,
      c.hourly_rate as client_hourly_rate
    from invoices i
    join clients c on c.id = i.client_id
    left join work_types wt on wt.id = i.work_type_id
    where i.business_id = ${businessId}
      -- Compared as text so a status the database doesn't know yet (a new
      -- enum value whose migration hasn't run) matches nothing instead of erroring.
      and i.status::text = any(${statuses}::text[])
      and (${billedView}::boolean or i.period_month is null)
    order by
      case when ${billedView}::boolean then coalesce(i.invoiced_date, i.created_at::date) end desc nulls last,
      case when not ${billedView}::boolean then coalesce(i.status_changed_at, i.created_at) end asc,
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
      clientLogoUrl: companyLogoUrl(row.client_logo_path),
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
  /** Total value of quotes still open (Draft + Sent) — fee for project quotes, estimated hours × rate for hourly ones. */
  openQuoteTotal: number;
  openQuoteCount: number;
  /** Sent quotes waiting on an answer. */
  sentQuoteCount: number;
  /** Accepted quotes whose work hasn't started yet — valued at what was quoted (see acceptedValue). */
  acceptedTotal: number;
  acceptedCount: number;
}


/** Ready-to-invoice and In-progress figures leave out monthly retainers — see listWorkItems. */
export async function getBillingSummary(businessId: string): Promise<BillingSummary> {
  const rows = await sql`
    select
      coalesce(sum(amount) filter (where status = 'READY_TO_INVOICE' and period_month is null), 0) as ready_total,
      count(*) filter (where status = 'READY_TO_INVOICE' and period_month is null)::int as ready_count,
      count(distinct client_id) filter (where status = 'READY_TO_INVOICE' and period_month is null)::int as ready_client_count,
      coalesce(sum(amount) filter (where status = 'NOT_INVOICED' and period_month is null), 0) as in_progress_total,
      count(*) filter (where status = 'NOT_INVOICED' and period_month is null)::int as in_progress_count,
      coalesce(sum(
        case when invoice_type = 'HOURLY' then coalesce(estimated_hours, 0) * coalesce(hourly_rate, 0) else amount end
      ) filter (where status in ('QUOTE_DRAFT', 'QUOTE_SENT')), 0) as open_quote_total,
      count(*) filter (where status in ('QUOTE_DRAFT', 'QUOTE_SENT'))::int as open_quote_count,
      count(*) filter (where status = 'QUOTE_SENT')::int as sent_quote_count,
      -- status::text, so this still runs before migration 060 adds ACCEPTED to the enum.
      coalesce(sum(
        coalesce(quoted_amount, case when invoice_type = 'HOURLY' then coalesce(estimated_hours, 0) * coalesce(hourly_rate, 0) else amount end)
      ) filter (where status::text = 'ACCEPTED'), 0) as accepted_total,
      count(*) filter (where status::text = 'ACCEPTED')::int as accepted_count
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
    openQuoteTotal: Number(row.open_quote_total),
    openQuoteCount: Number(row.open_quote_count),
    sentQuoteCount: Number(row.sent_quote_count),
    acceptedTotal: Number(row.accepted_total),
    acceptedCount: Number(row.accepted_count),
  };
}

// --- Time logged against work items (phase 2) ---

export interface WorkItemTimeEntry {
  id: string;
  workItemId: string;
  date: string;
  hours: number;
  description: string | null;
  /** Null when the owner logged it. */
  teamMemberName: string | null;
}

/** Time entries linked to any of `itemIds`, newest first — shown under each hourly work item. */
export async function listTimeEntriesForWorkItems(businessId: string, itemIds: string[]): Promise<WorkItemTimeEntry[]> {
  if (itemIds.length === 0) return [];
  const rows = await sql`
    select t.id, t.invoice_id, t.date, t.hours, t.description, tm.name as team_member_name
    from time_entries t
    left join team_members tm on tm.id = t.team_member_id
    where t.business_id = ${businessId} and t.invoice_id = any(${itemIds}::uuid[])
    order by t.date desc, t.created_at desc
  `;
  return rows.map((r) => {
    const row = r as Record<string, unknown>;
    return {
      id: row.id as string,
      workItemId: row.invoice_id as string,
      date: row.date as string,
      hours: Number(row.hours),
      description: (row.description as string | null) ?? null,
      teamMemberName: (row.team_member_name as string | null) ?? null,
    };
  });
}

/**
 * Once an hourly work item has time logged against it, its billable hours
 * are the sum of that time log, and its amount is hours × rate. Call this
 * after any change to a linked time entry (logged here, or edited/deleted on
 * the Hours & costs page). Billed items (Invoiced/Paid) are deliberately
 * left alone, so what was invoiced never shifts after the fact.
 */
export async function syncWorkItemHours(businessId: string, itemIds: (string | null)[]): Promise<void> {
  const ids = [...new Set(itemIds.filter((id): id is string => Boolean(id)))];
  if (ids.length === 0) return;
  await sql`
    update invoices i set
      hours = logged.total,
      amount = logged.total * coalesce(i.hourly_rate, 0)
    from (
      select inv.id, coalesce(sum(t.hours), 0) as total
      from invoices inv
      left join time_entries t on t.invoice_id = inv.id
      where inv.id = any(${ids}::uuid[])
      group by inv.id
    ) logged
    where i.id = logged.id
      and i.business_id = ${businessId}
      and i.invoice_type = 'HOURLY'
      and i.status in ('NOT_INVOICED', 'READY_TO_INVOICE')
  `;
}

/**
 * Logs time straight onto an hourly work item. If the item already had
 * hours typed in by hand but no time log yet, those hours are first
 * recorded as an opening entry, so switching to time logging never loses
 * them. Then the item's hours/amount are re-derived from the log.
 */
export async function logTimeOnWorkItem(
  businessId: string,
  item: { id: string; clientId: string; hours: string | null; hourlyRate: string | null; timeEntryCount: number; createdAt: string | Date },
  input: { date: string; hours: number; description: string | null }
): Promise<void> {
  const rate = item.hourlyRate !== null ? Number(item.hourlyRate) : null;
  const openingHours = item.timeEntryCount === 0 ? Number(item.hours ?? 0) : 0;
  const openingDate = new Date(item.createdAt).toISOString().slice(0, 10);
  await sql.transaction([
    ...(openingHours > 0
      ? [
          sql`
            insert into time_entries (client_id, business_id, team_member_id, date, hours, rate, billable, description, invoice_id, created_at)
            values (${item.clientId}, ${businessId}, null, ${openingDate}, ${openingHours}, ${rate}, true,
              'Hours entered on this work item before time logging', ${item.id}, ${new Date(item.createdAt).toISOString()})
          `,
        ]
      : []),
    sql`
      insert into time_entries (client_id, business_id, team_member_id, date, hours, rate, billable, description, invoice_id)
      values (${item.clientId}, ${businessId}, null, ${input.date}, ${input.hours}, ${rate}, true, ${input.description}, ${item.id})
    `,
  ]);
  await syncWorkItemHours(businessId, [item.id]);
}

export interface Retainers {
  /** This month's retainer entry for each active recurring client. */
  current: WorkItem[];
  /** Retainer entries from earlier months that aren't marked Paid yet, oldest first. */
  earlierUnpaid: WorkItem[];
}

/**
 * Monthly retainers for the Billing page's small "Monthly retainers" list:
 * whether this month's retainer has been invoiced and paid for each active
 * recurring client, plus any earlier month still not paid. Retainer entries
 * are created automatically each month (ensureRecurringInvoicesForAllActiveClients).
 */
export async function listRetainers(businessId: string, today: string): Promise<Retainers> {
  const rows = await sql`
    select
      i.*, wt.name as work_type_name,
      (select count(*) from time_entries t where t.invoice_id = i.id)::int as time_entry_count,
      c.company_name as client_name, c.type as client_type, c.color as client_color, c.logo_path as client_logo_path,
      c.hourly_rate as client_hourly_rate,
      (i.period_year = extract(year from ${today}::date) and i.period_month = extract(month from ${today}::date)) as is_current,
      c.status as client_status
    from invoices i
    join clients c on c.id = i.client_id
    left join work_types wt on wt.id = i.work_type_id
    where i.business_id = ${businessId}
      and i.period_month is not null
      and (
        (i.period_year = extract(year from ${today}::date) and i.period_month = extract(month from ${today}::date) and c.status = 'ACTIVE')
        or ((i.period_year, i.period_month) < (extract(year from ${today}::date)::int, extract(month from ${today}::date)::int) and i.status <> 'PAID')
      )
    order by i.period_year asc, i.period_month asc, c.company_name asc
  `;
  const current: WorkItem[] = [];
  const earlierUnpaid: WorkItem[] = [];
  for (const r of rows) {
    const row = r as Record<string, unknown>;
    const item: WorkItem = {
      ...mapInvoice(row),
      clientName: row.client_name as string,
      clientType: row.client_type as ClientType,
      clientColor: (row.client_color as EntityColor | null) ?? null,
      clientLogoUrl: companyLogoUrl(row.client_logo_path),
      clientHourlyRate: (row.client_hourly_rate as string | null) ?? null,
    };
    (row.is_current ? current : earlierUnpaid).push(item);
  }
  return { current, earlierUnpaid };
}

export interface StaleReadyItem {
  id: string;
  clientId: string;
  clientName: string;
  label: string;
  amount: number;
  daysReady: number;
}

/** Work items sitting in Ready to invoice for at least `minDays`, longest-waiting first — the nudge for the dashboard and Daily Brief. */
export async function listStaleReadyItems(businessId: string, today: string, minDays: number): Promise<StaleReadyItem[]> {
  const rows = await sql`
    select i.id, i.client_id, c.company_name as client_name, i.label, i.amount,
      (${today}::date - coalesce(i.status_changed_at, i.created_at)::date)::int as days_ready
    from invoices i
    join clients c on c.id = i.client_id
    where i.business_id = ${businessId}
      and i.status = 'READY_TO_INVOICE'
      and i.period_month is null
      and (${today}::date - coalesce(i.status_changed_at, i.created_at)::date) >= ${minDays}
    order by days_ready desc, c.company_name asc
  `;
  return rows.map((r) => {
    const row = r as Record<string, unknown>;
    return {
      id: row.id as string,
      clientId: row.client_id as string,
      clientName: row.client_name as string,
      label: row.label as string,
      amount: Number(row.amount),
      daysReady: Number(row.days_ready),
    };
  });
}

export interface StaleQuote {
  id: string;
  clientId: string;
  clientName: string;
  label: string;
  /** What the quote is worth (see quoteValue). */
  value: number;
  daysSent: number;
  /** The quote's valid-until date has passed. */
  pastValidUntil: boolean;
}

/**
 * Sent quotes that need a follow-up: no answer after `minDays`, or past
 * their valid-until date — longest-waiting first. The nudge for the
 * dashboard and Daily Brief.
 */
export async function listStaleQuotes(businessId: string, today: string, minDays: number): Promise<StaleQuote[]> {
  const rows = await sql`
    select i.id, i.client_id, c.company_name as client_name, i.label,
      case when i.invoice_type = 'HOURLY' then coalesce(i.estimated_hours, 0) * coalesce(i.hourly_rate, 0) else i.amount end as value,
      (${today}::date - coalesce(i.quote_sent_date, i.status_changed_at::date, i.created_at::date))::int as days_sent,
      coalesce(i.quote_valid_until < ${today}::date, false) as past_valid_until
    from invoices i
    join clients c on c.id = i.client_id
    where i.business_id = ${businessId}
      and i.status = 'QUOTE_SENT'
      and (
        (${today}::date - coalesce(i.quote_sent_date, i.status_changed_at::date, i.created_at::date)) >= ${minDays}
        or i.quote_valid_until < ${today}::date
      )
    order by days_sent desc, c.company_name asc
  `;
  return rows.map((r) => {
    const row = r as Record<string, unknown>;
    return {
      id: row.id as string,
      clientId: row.client_id as string,
      clientName: row.client_name as string,
      label: row.label as string,
      value: Number(row.value),
      daysSent: Number(row.days_sent),
      pastValidUntil: Boolean(row.past_valid_until),
    };
  });
}
