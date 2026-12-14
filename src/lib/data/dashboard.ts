import { sql } from "@/lib/db";
import { companyLogoUrl } from "@/lib/companyLogo";
import { ensureRecurringInvoicesForAllActiveClients } from "@/lib/data/clients";
import { listHotFollowUps, type HotFollowUp } from "@/lib/data/followups";
import { getLeadPipelineSummary, type LeadPipelineSummary } from "@/lib/data/leads";
import { getBusinessToday } from "@/lib/data/businesses";
import {
  getBillingSummary,
  listStaleQuotes,
  listStaleReadyItems,
  listWorkItems,
  type BillingSummary,
  type WorkItem,
} from "@/lib/data/billing";
import { QUOTE_FOLLOW_UP_DAYS, READY_TO_INVOICE_NUDGE_DAYS } from "@/lib/types";
import type { Client, ClientType, Task, TaskOwner, TaskPriority, TaskStatus, TaskType } from "@/lib/types";

export interface AttentionFlag {
  type: "invoice";
  message: string;
  href: string;
}

export interface DashboardData {
  projectClients: Client[];
  recurringClients: Client[];
  /** Work waiting to be invoiced / still in progress — the dashboard's billing reminder card. Null for team members — client billing is hidden from them entirely. */
  billing: BillingSummary | null;
  /** In-progress and Ready-to-invoice work items — the owner's "Billable work in progress" card. Empty for team members, who keep the Clients card instead. */
  billableWork: WorkItem[];
  hotFollowUps: HotFollowUp[];
  attentionFlags: AttentionFlag[];
  /** Up to 8 open to-dos, sorted overdue-first, then by priority (high to low), then by soonest due date — the extra headroom past the 5 actually shown lets the card's "Overdue" toggle filter without a second round trip. */
  todoSnapshot: Task[];
  pipelineSummary: LeadPipelineSummary;
  /** Every to-do not yet completed, regardless of due date. */
  openTodoCount: number;
  dueTodayCount: number;
  /** Open to-dos past their due date — may exceed how many appear in `todoSnapshot`, so the card's overdue count/link uses this instead of counting the fetched rows. */
  overdueTodoCount: number;
  /** "Today" in the operator's configured timezone (see src/lib/timezone.ts) — YYYY-MM-DD. */
  today: string;
}

function mapClient(row: Record<string, unknown>): Client {
  return {
    id: row.id as string,
    companyName: row.company_name as string,
    contactName: row.contact_name as string | null,
    contactEmail: row.contact_email as string | null,
    contactPhone: row.contact_phone as string | null,
    type: row.type as ClientType,
    status: row.status as Client["status"],
    rate: row.rate as string,
    hourlyRate: row.hourly_rate as string | null,
    // Not surfaced on the dashboard (no work-type badges here), so skip the join.
    workTypeId: row.work_type_id as string | null,
    workTypeName: null,
    workTypeOther: row.work_type_other as string | null,
    startDate: row.start_date as string | null,
    budgetedHours: row.budgeted_hours !== null ? Number(row.budgeted_hours) : null,
    logoUrl: companyLogoUrl(row.logo_path),
    color: row.color as Client["color"],
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
  };
}

/**
 * `accessibleClientIds`: null for the owner (no restriction); a team member's
 * exact client-access list otherwise. `isOwner` additionally gates
 * client-billing figures (revenue, stale-invoice flags), which stay hidden
 * from team members regardless of which clients they can see.
 * `selfAssigneeId`: the caller's own to-do board identity — null for the
 * owner, a team member's id otherwise — so the snapshot/counts only ever
 * reflect the viewer's own to-dos, never a colleague's.
 */
export async function getDashboardData(
  businessId: string,
  isOwner: boolean,
  accessibleClientIds: string[] | null,
  selfAssigneeId: string | null,
  /** Ready-to-invoice reminder threshold, in days (Settings → Invoicing). */
  readyToInvoiceNudgeDays: number = READY_TO_INVOICE_NUDGE_DAYS,
  /** Quote follow-up threshold, in days (Settings → Invoicing). */
  quoteFollowUpDays: number = QUOTE_FOLLOW_UP_DAYS
): Promise<DashboardData> {
  const today = await getBusinessToday(businessId);

  // Lazily create this month's recurring invoice rows for active recurring
  // clients so the dashboard/invoicing views always reflect the current month.
  await ensureRecurringInvoicesForAllActiveClients(businessId, today);

  const [
    activeRows,
    billing,
    staleReadyItems,
    staleQuotes,
    hotFollowUps,
    staleInvoiceRows,
    todoRows,
    pipelineSummary,
    openTodoCountRows,
    dueTodayCountRows,
    overdueTodoCountRows,
    billableWork,
  ] = await Promise.all([
    sql`
      select * from clients
      where business_id = ${businessId} and status = 'ACTIVE'
        and (${accessibleClientIds ?? null}::uuid[] is null or id = any(${accessibleClientIds ?? null}::uuid[]))
      order by company_name asc
    `,
    isOwner ? getBillingSummary(businessId) : Promise.resolve(null),
    isOwner ? listStaleReadyItems(businessId, today, readyToInvoiceNudgeDays) : Promise.resolve([]),
    isOwner ? listStaleQuotes(businessId, today, quoteFollowUpDays) : Promise.resolve([]),
    listHotFollowUps(businessId, today, accessibleClientIds),
    isOwner
      ? sql`
          select c.id as client_id, c.company_name as client_name
          from invoices i
          join clients c on c.id = i.client_id
          where i.business_id = ${businessId} and c.status = 'ACTIVE'
            and i.status in ('NOT_INVOICED', 'READY_TO_INVOICE')
            and i.period_year = extract(year from ${today}::date)
            and i.period_month = extract(month from ${today}::date)
            and extract(day from ${today}::date) > 15
        `
      : Promise.resolve([]),
    sql`
      select t.*, coalesce(array_agg(tg.name) filter (where tg.name is not null), '{}') as tags,
        creator_tm.name as created_by_name
      from todos t
      left join todo_tags tt on tt.todo_id = t.id
      left join tags tg on tg.id = tt.tag_id
      left join team_members creator_tm on creator_tm.id = t.created_by_team_member_id
      where t.business_id = ${businessId}
        and t.owned_by = 'TEAM'
        and t.status <> 'COMPLETED'
        and t.assigned_to_team_member_id is not distinct from ${selfAssigneeId}::uuid
        and (${isOwner} or t.partner_id is null)
      group by t.id, creator_tm.name
      order by
        (t.due_date is not null and t.due_date < ${today}::date) desc,
        case t.priority when 'HIGH' then 0 when 'MEDIUM' then 1 else 2 end,
        (t.due_date is null),
        t.due_date asc,
        t.created_at desc
      limit 8
    `,
    getLeadPipelineSummary(businessId, today),
    sql`
      select count(*)::int as count from todos
      where business_id = ${businessId}
        and owned_by = 'TEAM'
        and status <> 'COMPLETED' and assigned_to_team_member_id is not distinct from ${selfAssigneeId}::uuid
        and (${isOwner} or partner_id is null)
    `,
    sql`
      select count(*)::int as count from todos
      where business_id = ${businessId}
        and owned_by = 'TEAM'
        and status <> 'COMPLETED' and due_date = ${today}::date
        and assigned_to_team_member_id is not distinct from ${selfAssigneeId}::uuid
        and (${isOwner} or partner_id is null)
    `,
    sql`
      select count(*)::int as count from todos
      where business_id = ${businessId}
        and owned_by = 'TEAM'
        and status <> 'COMPLETED' and due_date < ${today}::date
        and assigned_to_team_member_id is not distinct from ${selfAssigneeId}::uuid
        and (${isOwner} or partner_id is null)
    `,
    isOwner ? listWorkItems(businessId, ["NOT_INVOICED", "READY_TO_INVOICE"]) : Promise.resolve([] as WorkItem[]),
  ]);

  const activeClients = activeRows.map((r) => mapClient(r as Record<string, unknown>));
  const projectClients = activeClients.filter((c) => c.type === "PROJECT");
  const recurringClients = activeClients.filter((c) => c.type === "RECURRING");

  const attentionFlags: AttentionFlag[] = [];
  // Work marked Ready to invoice but left sitting — one flag per client, oldest first.
  const staleByClient = new Map<string, { name: string; count: number; maxDays: number }>();
  for (const item of staleReadyItems) {
    const entry = staleByClient.get(item.clientId) ?? { name: item.clientName, count: 0, maxDays: 0 };
    entry.count += 1;
    entry.maxDays = Math.max(entry.maxDays, item.daysReady);
    staleByClient.set(item.clientId, entry);
  }
  for (const entry of staleByClient.values()) {
    attentionFlags.push({
      type: "invoice",
      message:
        entry.count === 1
          ? `${entry.name} — ready to invoice for ${entry.maxDays} days`
          : `${entry.name} — ${entry.count} items ready to invoice (up to ${entry.maxDays} days)`,
      href: "/billing",
    });
  }
  // Sent quotes with no answer (or past their valid-until date) — one flag per client.
  const quotesByClient = new Map<string, { name: string; count: number; maxDays: number; label: string; expired: boolean }>();
  for (const quote of staleQuotes) {
    const entry = quotesByClient.get(quote.clientId) ?? {
      name: quote.clientName,
      count: 0,
      maxDays: 0,
      label: quote.label,
      expired: false,
    };
    entry.count += 1;
    entry.maxDays = Math.max(entry.maxDays, quote.daysSent);
    entry.expired = entry.expired || quote.pastValidUntil;
    quotesByClient.set(quote.clientId, entry);
  }
  for (const entry of quotesByClient.values()) {
    attentionFlags.push({
      type: "invoice",
      message:
        entry.count === 1
          ? entry.expired
            ? `${entry.name} — quote "${entry.label}" is past its valid-until date`
            : `${entry.name} — quote "${entry.label}" sent ${entry.maxDays} days ago, no answer yet`
          : `${entry.name} — ${entry.count} quotes waiting on an answer (up to ${entry.maxDays} days)`,
      href: "/billing?view=quotes",
    });
  }
  for (const row of staleInvoiceRows) {
    const r = row as Record<string, unknown>;
    attentionFlags.push({
      type: "invoice",
      message: `${r.client_name} — this month's retainer hasn't been invoiced yet`,
      href: `/clients/${r.client_id}`,
    });
  }
  const todoSnapshot: Task[] = todoRows.map((r) => {
    const row = r as Record<string, unknown>;
    return {
      id: row.id as string,
      title: row.title as string,
      description: row.description as string | null,
      dueDate: row.due_date as string | null,
      status: row.status as TaskStatus,
      priority: row.priority as TaskPriority,
      type: row.type as TaskType,
      // Not surfaced on the dashboard (no type badges here), so skip the join.
      todoTypeId: row.todo_type_id as string | null,
      todoTypeName: null,
      clientId: row.client_id as string | null,
      leadId: row.lead_id as string | null,
      partnerId: row.partner_id as string | null,
      createdAt: row.created_at as string,
      updatedAt: row.updated_at as string,
      tags: ((row.tags as string[]) ?? []).filter(Boolean).sort(),
      assignedToTeamMemberId: row.assigned_to_team_member_id as string | null,
      createdByTeamMemberId: row.created_by_team_member_id as string | null,
      createdByName: (row.created_by_name as string | null) ?? "Owner",
      meetingNoteId: row.meeting_note_id as string | null,
      ownedBy: row.owned_by as TaskOwner,
    };
  });

  // ClientsPanel is a Client Component — its props (including `rate`) are
  // serialized to the browser regardless of whether the UI renders the
  // figure, so strip it here rather than trusting the component alone.
  const sanitizeClientRate = (c: Client): Client => (isOwner ? c : { ...c, rate: "0" });

  return {
    projectClients: projectClients.map(sanitizeClientRate),
    recurringClients: recurringClients.map(sanitizeClientRate),
    billing,
    billableWork,
    hotFollowUps,
    attentionFlags,
    todoSnapshot,
    today,
    pipelineSummary,
    openTodoCount: Number((openTodoCountRows[0] as Record<string, unknown>).count),
    dueTodayCount: Number((dueTodayCountRows[0] as Record<string, unknown>).count),
    overdueTodoCount: Number((overdueTodoCountRows[0] as Record<string, unknown>).count),
  };
}
