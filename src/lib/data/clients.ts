import { sql } from "@/lib/db";
import { companyLogoUrl } from "@/lib/companyLogo";
import { monthName } from "@/lib/format";
import { listTasks } from "@/lib/data/todos";
import type {
  Client,
  ClientLink,
  ClientNote,
  ClientStatus,
  ClientType,
  ClientWithRelations,
  EntityColor,
  Invoice,
  InvoiceStatus,
  InvoiceType,
} from "@/lib/types";
import { listFollowUpsForClient } from "@/lib/data/followups";
import { listMeetingNotes } from "@/lib/data/meetingnotes";
import { listDocumentsForClient } from "@/lib/data/documents";

function mapClient(row: Record<string, unknown>): Client {
  return {
    id: row.id as string,
    companyName: row.company_name as string,
    contactName: row.contact_name as string | null,
    contactEmail: row.contact_email as string | null,
    contactPhone: row.contact_phone as string | null,
    type: row.type as ClientType,
    status: row.status as ClientStatus,
    rate: row.rate as string,
    hourlyRate: row.hourly_rate as string | null,
    workTypeId: row.work_type_id as string | null,
    workTypeName: (row.work_type_name as string | null) ?? null,
    workTypeOther: row.work_type_other as string | null,
    startDate: row.start_date as string | null,
    budgetedHours: row.budgeted_hours !== null ? Number(row.budgeted_hours) : null,
    logoUrl: companyLogoUrl(row.logo_path),
    color: row.color as EntityColor | null,
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
  };
}

function mapNote(row: Record<string, unknown>): ClientNote {
  return {
    id: row.id as string,
    clientId: row.client_id as string,
    body: row.body as string,
    createdAt: row.created_at as string,
    authorTeamMemberId: (row.author_team_member_id as string | null) ?? null,
    authorName: (row.author_name as string | null) ?? null,
  };
}

function mapLink(row: Record<string, unknown>): ClientLink {
  return {
    id: row.id as string,
    clientId: row.client_id as string,
    label: row.label as string,
    url: row.url as string,
  };
}

export function mapInvoice(row: Record<string, unknown>): Invoice {
  return {
    id: row.id as string,
    clientId: row.client_id as string,
    label: row.label as string,
    amount: row.amount as string,
    invoiceType: row.invoice_type as InvoiceType,
    hours: row.hours as string | null,
    hourlyRate: row.hourly_rate as string | null,
    estimatedHours: (row.estimated_hours as string | null) ?? null,
    description: row.description as string | null,
    invoiceRef: (row.invoice_ref as string | null) ?? null,
    status: row.status as InvoiceStatus,
    statusChangedAt: (row.status_changed_at as string | null) ?? null,
    timeEntryCount: Number(row.time_entry_count ?? 0),
    invoicedDate: row.invoiced_date as string | null,
    paidDate: row.paid_date as string | null,
    quoteSentDate: (row.quote_sent_date as string | null) ?? null,
    quoteValidUntil: (row.quote_valid_until as string | null) ?? null,
    quoteDecidedDate: (row.quote_decided_date as string | null) ?? null,
    quotedAmount: (row.quoted_amount as string | null) ?? null,
    quotedHours: (row.quoted_hours as string | null) ?? null,
    proposalFileName: (row.proposal_file_name as string | null) ?? null,
    proposalFileSize: row.proposal_file_size != null ? Number(row.proposal_file_size) : null,
    periodMonth: row.period_month as number | null,
    periodYear: row.period_year as number | null,
    workTypeId: row.work_type_id as string | null,
    workTypeName: (row.work_type_name as string | null) ?? null,
    workTypeOther: row.work_type_other as string | null,
    createdAt: row.created_at as string,
  };
}

export interface ClientFilters {
  status?: ClientStatus;
  type?: ClientType;
  limit?: number;
  offset?: number;
  /** Team-member scoping: restrict results to these client IDs. Undefined/null = no restriction (owner). */
  accessibleClientIds?: string[] | null;
  /** Case-insensitive match on company or contact name. */
  search?: string;
}

export async function listClients(
  businessId: string,
  filters: ClientFilters = {}
): Promise<(Client & { readyToInvoiceTotal: number })[]> {
  const search = filters.search?.trim() ? `%${filters.search.trim()}%` : null;
  const rows = await sql`
    select
      c.*,
      wt.name as work_type_name,
      coalesce(inv.ready_total, 0) as ready_to_invoice_total
    from clients c
    left join work_types wt on wt.id = c.work_type_id
    left join (
      -- Work marked Ready to invoice (not monthly retainers, which have their own list on Billing) — the one billing signal shown on the Clients list.
      select client_id, sum(amount) filter (where status = 'READY_TO_INVOICE' and period_month is null) as ready_total
      from invoices
      where business_id = ${businessId}
      group by client_id
    ) inv on inv.client_id = c.id
    where c.business_id = ${businessId}
      and (${filters.status ?? null}::client_status is null or c.status = ${filters.status ?? null})
      and (${filters.type ?? null}::client_type is null or c.type = ${filters.type ?? null})
      and (${filters.accessibleClientIds ?? null}::uuid[] is null or c.id = any(${filters.accessibleClientIds ?? null}::uuid[]))
      and (${search}::text is null or c.company_name ilike ${search} or c.contact_name ilike ${search})
    order by c.status = 'ACTIVE' desc, c.company_name asc
    limit ${filters.limit ?? null}
    offset ${filters.offset ?? 0}
  `;
  return rows.map((row) => ({
    ...mapClient(row as Record<string, unknown>),
    readyToInvoiceTotal: Number((row as Record<string, unknown>).ready_to_invoice_total),
  }));
}

/** Whether `clientId` belongs to `businessId` — the tenant-isolation check behind requireClientAccess, independent of any team-member access-list scoping. */
export async function clientBelongsToBusiness(clientId: string, businessId: string): Promise<boolean> {
  const rows = await sql`select 1 from clients where id = ${clientId} and business_id = ${businessId}`;
  return rows.length > 0;
}

/** Cheap lookup — used as a fallback when a team member's edit form doesn't submit rate/hourlyRate at all (see ClientForm's hideRate). */
export async function getClientRate(id: string, businessId: string): Promise<{ rate: number; hourlyRate: number | null }> {
  const rows = await sql`select rate, hourly_rate from clients where id = ${id} and business_id = ${businessId}`;
  const row = rows[0] as Record<string, unknown> | undefined;
  return row ? { rate: Number(row.rate), hourlyRate: row.hourly_rate !== null ? Number(row.hourly_rate) : null } : { rate: 0, hourlyRate: null };
}

export async function getClient(id: string, businessId: string): Promise<ClientWithRelations | null> {
  const [clientRows, noteRows, linkRows, invoiceRows, tasks, followUps, meetingNotes, documents] =
    await Promise.all([
      sql`
        select c.*, wt.name as work_type_name from clients c
        left join work_types wt on wt.id = c.work_type_id
        where c.id = ${id} and c.business_id = ${businessId}
      `,
      sql`
        select n.*, tm.name as author_name
        from client_notes n
        left join team_members tm on tm.id = n.author_team_member_id
        where n.client_id = ${id} and n.business_id = ${businessId}
        order by n.created_at desc
      `,
      sql`select * from client_links where client_id = ${id} and business_id = ${businessId} order by created_at asc`,
      sql`
        select i.*, wt.name as work_type_name,
          (select count(*) from time_entries t where t.invoice_id = i.id)::int as time_entry_count
        from invoices i
        left join work_types wt on wt.id = i.work_type_id
        where i.client_id = ${id} and i.business_id = ${businessId}
        order by i.period_year desc nulls last, i.period_month desc nulls last, i.created_at desc
      `,
      listTasks(businessId, { clientId: id, includeExternal: true }),
      listFollowUpsForClient(id, businessId),
      listMeetingNotes(businessId, { clientId: id }),
      listDocumentsForClient(id, businessId),
    ]);

  if (clientRows.length === 0) return null;

  return {
    ...mapClient(clientRows[0] as Record<string, unknown>),
    notes: noteRows.map((r) => mapNote(r as Record<string, unknown>)),
    links: linkRows.map((r) => mapLink(r as Record<string, unknown>)),
    invoices: invoiceRows.map((r) => mapInvoice(r as Record<string, unknown>)),
    tasks,
    followUps,
    meetingNotes,
    documents,
  };
}

export interface ClientInput {
  companyName: string;
  contactName?: string | null;
  contactEmail?: string | null;
  contactPhone?: string | null;
  type: ClientType;
  status: ClientStatus;
  rate: number;
  /** What to bill this client per hour of tracked time — separate from `rate`. Null if never set. */
  hourlyRate?: number | null;
  workTypeId?: string | null;
  workTypeOther?: string | null;
  startDate?: string | null;
  budgetedHours?: number | null;
  color?: EntityColor | null;
}

export async function createClient(businessId: string, input: ClientInput, today: string): Promise<Client> {
  const rows = await sql`
    insert into clients (business_id, company_name, contact_name, contact_email, contact_phone, type, status, rate, hourly_rate, work_type_id, work_type_other, start_date, budgeted_hours, color)
    values (
      ${businessId}, ${input.companyName}, ${input.contactName ?? null}, ${input.contactEmail ?? null}, ${input.contactPhone ?? null},
      ${input.type}, ${input.status}, ${input.rate}, ${input.hourlyRate ?? null}, ${input.workTypeId ?? null}, ${input.workTypeOther ?? null}, ${input.startDate ?? null},
      ${input.budgetedHours ?? null}, ${input.color ?? null}
    )
    returning *
  `;
  const client = mapClient(rows[0] as Record<string, unknown>);

  if (client.type === "RECURRING") {
    await ensureCurrentMonthRecurringInvoice(businessId, client.id, input.rate, today);
  }

  return client;
}

export async function updateClient(id: string, businessId: string, input: ClientInput, today: string): Promise<void> {
  await sql`
    update clients set
      company_name = ${input.companyName},
      contact_name = ${input.contactName ?? null},
      contact_email = ${input.contactEmail ?? null},
      contact_phone = ${input.contactPhone ?? null},
      type = ${input.type},
      status = ${input.status},
      rate = ${input.rate},
      hourly_rate = ${input.hourlyRate ?? null},
      work_type_id = ${input.workTypeId ?? null},
      work_type_other = ${input.workTypeOther ?? null},
      start_date = ${input.startDate ?? null},
      budgeted_hours = ${input.budgetedHours ?? null},
      color = ${input.color ?? null},
      updated_at = now()
    where id = ${id} and business_id = ${businessId}
  `;

  if (input.type === "RECURRING") {
    await ensureCurrentMonthRecurringInvoice(businessId, id, input.rate, today);
  }
}

export async function setClientStatus(id: string, businessId: string, status: ClientStatus): Promise<void> {
  await sql`update clients set status = ${status}, updated_at = now() where id = ${id} and business_id = ${businessId}`;
}

export async function setClientColor(id: string, businessId: string, color: EntityColor | null): Promise<void> {
  await sql`update clients set color = ${color}, updated_at = now() where id = ${id} and business_id = ${businessId}`;
}

/**
 * Permanently erases a client and everything under it (follow-ups, meeting
 * notes, invoices, time/cost entries, documents, notes, links — all
 * cascade-deleted by their foreign keys). Only allowed once the client is
 * already archived, mirroring the equivalent "must be suspended first" guard
 * on deleteBusiness — a hard stop against deleting a client that's still in
 * active use.
 */
export async function deleteClient(id: string, businessId: string): Promise<void> {
  const rows = await sql`select 1 from clients where id = ${id} and business_id = ${businessId} and status = 'CHURNED'`;
  if (rows.length === 0) {
    throw new Error("Archive this client before deleting it permanently.");
  }
  // Child rows go first, explicitly, for the same reason as leads.deleteLead:
  // the composite (client_id, business_id) FKs from migration 018 have no
  // delete action and can be checked before the cascade has run.
  await sql.transaction([
    sql`delete from follow_ups where client_id = ${id} and business_id = ${businessId}`,
    sql`delete from meeting_notes where client_id = ${id} and business_id = ${businessId}`,
    sql`delete from time_entries where client_id = ${id} and business_id = ${businessId}`,
    sql`delete from fixed_costs where client_id = ${id} and business_id = ${businessId}`,
    sql`delete from documents where client_id = ${id} and business_id = ${businessId}`,
    sql`delete from clients where id = ${id} and business_id = ${businessId} and status = 'CHURNED'`,
  ]);
}

// --- Notes ---

export async function addClientNote(
  clientId: string,
  businessId: string,
  body: string,
  authorTeamMemberId: string | null
): Promise<void> {
  await sql`insert into client_notes (client_id, business_id, body, author_team_member_id) values (${clientId}, ${businessId}, ${body}, ${authorTeamMemberId})`;
}

export async function updateClientNote(id: string, businessId: string, body: string): Promise<void> {
  await sql`update client_notes set body = ${body} where id = ${id} and business_id = ${businessId}`;
}

/** Cheap single-column lookup — names the client in a mention notification's message without loading the full record. */
export async function getClientCompanyName(id: string, businessId: string): Promise<string | null> {
  const rows = await sql`select company_name from clients where id = ${id} and business_id = ${businessId}`;
  return rows[0] ? ((rows[0] as Record<string, unknown>).company_name as string) : null;
}

/** Cheap lookup — used to default a new invoice's work-type fields from its client at creation time (see addInvoice in app/(app)/clients/actions.ts). */
export async function getClientWorkType(
  id: string,
  businessId: string
): Promise<{ workTypeId: string | null; workTypeOther: string | null } | null> {
  const rows = await sql`select work_type_id, work_type_other from clients where id = ${id} and business_id = ${businessId}`;
  const row = rows[0] as Record<string, unknown> | undefined;
  return row ? { workTypeId: row.work_type_id as string | null, workTypeOther: row.work_type_other as string | null } : null;
}

// --- Links ---

export async function addClientLink(
  clientId: string,
  businessId: string,
  label: string,
  url: string
): Promise<void> {
  await sql`insert into client_links (client_id, business_id, label, url) values (${clientId}, ${businessId}, ${label}, ${url})`;
}

export async function deleteClientLink(id: string, businessId: string): Promise<void> {
  await sql`delete from client_links where id = ${id} and business_id = ${businessId}`;
}

// --- Invoices ---

export interface InvoiceInput {
  label: string;
  /** For HOURLY invoices this is hours * hourlyRate, computed by the caller. */
  amount: number;
  invoiceType: InvoiceType;
  hours: number | null;
  hourlyRate: number | null;
  estimatedHours: number | null;
  description: string | null;
  invoiceRef: string | null;
  status: InvoiceStatus;
  invoicedDate: string | null;
  paidDate: string | null;
  /** Quotes only — the caller fills in today for a sent quote with no date, and clears it for a draft. */
  quoteSentDate?: string | null;
  quoteValidUntil?: string | null;
  /** Only read by addInvoice — see mapInvoice's field comment on why updateInvoice never touches these. */
  workTypeId?: string | null;
  workTypeOther?: string | null;
}

export async function addInvoice(clientId: string, businessId: string, input: InvoiceInput): Promise<{ id: string }> {
  const rows = await sql`
    insert into invoices (client_id, business_id, label, amount, invoice_type, hours, hourly_rate, estimated_hours, description, invoice_ref, status, status_changed_at, invoiced_date, paid_date, quote_sent_date, quote_valid_until, quote_decided_date, work_type_id, work_type_other)
    values (
      ${clientId}, ${businessId}, ${input.label}, ${input.amount},
      ${input.invoiceType}, ${input.hours}, ${input.hourlyRate}, ${input.estimatedHours}, ${input.description},
      ${input.invoiceRef}, ${input.status}, now(), ${input.invoicedDate}, ${input.paidDate},
      ${input.quoteSentDate ?? null}, ${input.quoteValidUntil ?? null},
      null,
      ${input.workTypeId ?? null}, ${input.workTypeOther ?? null}
    )
    returning id
  `;
  return { id: (rows[0] as Record<string, unknown>).id as string };
}

/**
 * Deliberately never touches work_type_id/work_type_other — those are set
 * once at creation (defaulted from the client's work type at that moment,
 * see addInvoice's caller in actions.ts) and stay historically accurate even
 * if the client's work type later changes. The edit form has no work-type
 * field, so there's nothing in `input` to write here anyway.
 */
export async function updateInvoice(id: string, businessId: string, input: InvoiceInput, today: string): Promise<void> {
  // What the quote is worth, as edited — snapshotted if this edit accepts it.
  const quoted =
    input.invoiceType === "HOURLY" ? (input.estimatedHours ?? 0) * (input.hourlyRate ?? 0) : input.amount;
  await sql`
    update invoices set
      quote_sent_date = ${input.quoteSentDate ?? null},
      quote_valid_until = ${input.quoteValidUntil ?? null},
      quote_decided_date = case
        when ${input.status}::text in ('QUOTE_DRAFT', 'QUOTE_SENT') then null
        when status::text = ${input.status} then quote_decided_date
        when ${input.status}::text in ('QUOTE_DECLINED', 'QUOTE_EXPIRED') or starts_with(status::text, 'QUOTE_') then ${today}::date
        else quote_decided_date
      end,
      quoted_amount = case
        when starts_with(${input.status}::text, 'QUOTE_') then null
        -- Still accepted, not started: an edit to the price updates what was agreed.
        when ${input.status}::text = 'ACCEPTED' then ${quoted}
        when starts_with(status::text, 'QUOTE_') then ${quoted}
        else quoted_amount
      end,
      quoted_hours = case
        when starts_with(${input.status}::text, 'QUOTE_') then null
        when ${input.status}::text = 'ACCEPTED' then ${input.estimatedHours}
        when starts_with(status::text, 'QUOTE_') then ${input.estimatedHours}
        else quoted_hours
      end,
      label = ${input.label},
      amount = ${input.amount},
      invoice_type = ${input.invoiceType},
      hours = ${input.hours},
      hourly_rate = ${input.hourlyRate},
      estimated_hours = ${input.estimatedHours},
      description = ${input.description},
      invoice_ref = ${input.invoiceRef},
      status_changed_at = case when status::text = ${input.status} then status_changed_at else now() end,
      status = ${input.status},
      invoiced_date = ${input.invoicedDate},
      paid_date = ${input.paidDate}
    where id = ${id} and business_id = ${businessId}
  `;
}

export async function getInvoice(id: string, businessId: string): Promise<Invoice | null> {
  const rows = await sql`
    select i.*, (select count(*) from time_entries t where t.invoice_id = i.id)::int as time_entry_count
    from invoices i
    where i.id = ${id} and i.business_id = ${businessId}
  `;
  return rows[0] ? mapInvoice(rows[0] as Record<string, unknown>) : null;
}

/**
 * Where a work item's proposal document is stored (migration 060), or null
 * when none is attached. `select *` rather than naming the column, so this
 * still runs (and finds nothing) before the migration has been applied.
 */
export async function getInvoiceProposal(
  id: string,
  businessId: string
): Promise<{ clientId: string; fileName: string; filePath: string } | null> {
  const rows = await sql`select * from invoices where id = ${id} and business_id = ${businessId}`;
  const row = rows[0] as Record<string, unknown> | undefined;
  if (!row || !row.proposal_file_path) return null;
  return {
    clientId: row.client_id as string,
    fileName: (row.proposal_file_name as string | null) ?? "proposal",
    filePath: row.proposal_file_path as string,
  };
}

/** Attaches (or, with null, detaches) a work item's proposal document. The file itself is uploaded/removed by the caller. */
export async function setInvoiceProposal(
  id: string,
  businessId: string,
  file: { fileName: string; filePath: string; fileSize: number } | null
): Promise<void> {
  await sql`
    update invoices set
      proposal_file_name = ${file?.fileName ?? null},
      proposal_file_path = ${file?.filePath ?? null},
      proposal_file_size = ${file?.fileSize ?? null}
    where id = ${id} and business_id = ${businessId}
  `;
}

export async function deleteInvoice(id: string, businessId: string): Promise<void> {
  await sql`delete from invoices where id = ${id} and business_id = ${businessId}`;
}

/**
 * Also backfills invoiced_date defensively — every current call site only
 * reaches this once an invoice is already INVOICED (so invoiced_date is
 * already set), but this keeps the guarantee ("PAID always has both dates")
 * true even if a future caller marks a NOT_INVOICED invoice paid directly.
 */
export async function markInvoicePaid(id: string, businessId: string, today: string): Promise<void> {
  await sql`
    update invoices set
      status = 'PAID',
      invoiced_date = coalesce(invoiced_date, ${today}::date),
      paid_date = coalesce(paid_date, ${today}::date)
    where id = ${id} and business_id = ${businessId}
  `;
}

/**
 * One-click status change from the Billing views. Keeps the date columns
 * consistent with the status so revenue reports (which key off
 * invoiced_date, and only count INVOICED/PAID) stay correct:
 * - moving to INVOICED/PAID stamps invoiced_date (and paid_date for PAID)
 *   with today unless already set;
 * - moving back to an unbilled status clears both dates, and moving from
 *   PAID back to INVOICED clears paid_date.
 */
export async function setInvoiceStatus(id: string, businessId: string, status: InvoiceStatus, today: string): Promise<void> {
  // Quotes: sending stamps the sent date; a decision (accept / decline /
  // expire) stamps the decided date; accepting — moving from a quote status
  // to a work status — snapshots what was quoted; moving back to a quote
  // clears the snapshot.
  await sql`
    update invoices set
      quote_sent_date = case
        when ${status}::text = 'QUOTE_DRAFT' then null
        when ${status}::text = 'QUOTE_SENT' then coalesce(quote_sent_date, ${today}::date)
        else quote_sent_date
      end,
      quote_decided_date = case
        when ${status}::text in ('QUOTE_DRAFT', 'QUOTE_SENT') then null
        when status::text = ${status} then quote_decided_date
        when ${status}::text in ('QUOTE_DECLINED', 'QUOTE_EXPIRED') or starts_with(status::text, 'QUOTE_') then ${today}::date
        else quote_decided_date
      end,
      quoted_amount = case
        when starts_with(${status}::text, 'QUOTE_') then null
        when starts_with(status::text, 'QUOTE_') then
          case when invoice_type = 'HOURLY' then coalesce(estimated_hours, 0) * coalesce(hourly_rate, 0) else amount end
        else quoted_amount
      end,
      quoted_hours = case
        when starts_with(${status}::text, 'QUOTE_') then null
        when starts_with(status::text, 'QUOTE_') then estimated_hours
        else quoted_hours
      end,
      status_changed_at = case when status::text = ${status} then status_changed_at else now() end,
      status = ${status},
      invoiced_date = case
        when ${status} in ('INVOICED', 'PAID') then coalesce(invoiced_date, ${today}::date)
        else null
      end,
      paid_date = case
        when ${status} = 'PAID' then coalesce(paid_date, ${today}::date)
        else null
      end
    where id = ${id} and business_id = ${businessId}
  `;
}

export async function ensureCurrentMonthRecurringInvoice(
  businessId: string,
  clientId: string,
  rate: number,
  today: string,
  workTypeId: string | null = null,
  workTypeOther: string | null = null
): Promise<void> {
  const [year, month] = today.split("-").map(Number);
  const label = `${monthName(month)} ${year}`;
  await sql`
    insert into invoices (client_id, business_id, label, amount, status, period_month, period_year, work_type_id, work_type_other)
    values (${clientId}, ${businessId}, ${label}, ${rate}, 'NOT_INVOICED', ${month}, ${year}, ${workTypeId}, ${workTypeOther})
    on conflict (client_id, period_year, period_month) where period_month is not null do nothing
  `;
}

export async function ensureRecurringInvoicesForAllActiveClients(businessId: string, today: string): Promise<void> {
  const clients = await sql`
    select id, rate, work_type_id, work_type_other from clients
    where business_id = ${businessId} and type = 'RECURRING' and status = 'ACTIVE'
  `;
  await Promise.all(
    clients.map((c) => {
      const row = c as Record<string, unknown>;
      return ensureCurrentMonthRecurringInvoice(
        businessId,
        row.id as string,
        Number(row.rate),
        today,
        row.work_type_id as string | null,
        row.work_type_other as string | null
      );
    })
  );
}
