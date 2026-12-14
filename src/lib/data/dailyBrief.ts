import { sql } from "@/lib/db";
import { sendDailyBriefEmail } from "@/lib/email";
import { formatCurrency, formatDateInput } from "@/lib/format";
import { listStaleQuotes, listWorkItems } from "@/lib/data/billing";
import { QUOTE_FOLLOW_UP_DAYS, daysSince } from "@/lib/types";

export interface DailyBriefItem {
  id: string;
  label: string;
  link: string;
  kind: "task" | "follow-up";
  dueDate: string;
}

export interface DailyBriefData {
  overdue: DailyBriefItem[];
  dueToday: DailyBriefItem[];
  /** Not-yet-due tasks/follow-ups, soonest first, capped — a forward look at what's coming, not just what's on fire today. */
  upcoming: DailyBriefItem[];
  /** Most recent notification messages for this recipient in the last 24h, capped — the rest is summarized by recentActivityCount. */
  recentActivity: string[];
  recentActivityCount: number;
}

const UPCOMING_LIMIT = 5;
const BUCKET_LIMIT = 8;

interface TaskRow {
  id: string;
  title: string;
  due_date: string | Date;
}

interface FollowUpRow {
  id: string;
  label: string;
  date: string | Date;
  client_id: string | null;
  lead_id: string | null;
  partner_id: string | null;
  prospect_id: string | null;
}

function followUpLink(row: FollowUpRow): string {
  if (row.client_id) return `/clients/${row.client_id}`;
  if (row.lead_id) return `/leads/${row.lead_id}`;
  if (row.partner_id) return `/partners/${row.partner_id}`;
  return `/prospects?open=${row.prospect_id}`;
}

/**
 * Everything the Daily Brief needs for one recipient: the same
 * overdue/due-today split the bell icon's "right now" panel already
 * computes (see getNotificationSnapshot in notifications.ts), plus a
 * forward-looking "upcoming" bucket that panel doesn't have, plus a light
 * recap of what happened in the last 24h. All live-computed, same as the
 * rest of this app's ambient notification state — nothing here is
 * persisted beyond the source todos/follow_ups/notifications rows
 * themselves.
 */
export async function getDailyBriefItems(
  businessId: string,
  recipientTeamMemberId: string | null,
  today: string
): Promise<DailyBriefData> {
  const [taskRows, followUpRows, activityRows, activityCountRows] = await Promise.all([
    sql`
      select id, title, due_date from todos
      where business_id = ${businessId} and owned_by = 'TEAM' and status <> 'COMPLETED'
        and assigned_to_team_member_id is not distinct from ${recipientTeamMemberId}::uuid
        and due_date is not null
        and (lead_id is null or not exists (select 1 from leads l where l.id = todos.lead_id and l.archived_at is not null))
      order by due_date asc
      limit 100
    `,
    sql`
      select id, label, date, client_id, lead_id, partner_id, prospect_id from follow_ups
      where business_id = ${businessId} and status = 'UPCOMING'
        and assigned_to_team_member_id is not distinct from ${recipientTeamMemberId}::uuid
        and (lead_id is null or not exists (select 1 from leads l where l.id = follow_ups.lead_id and l.archived_at is not null))
      order by date asc
      limit 100
    `,
    sql`
      select message from notifications
      where business_id = ${businessId}
        and recipient_team_member_id is not distinct from ${recipientTeamMemberId}::uuid
        and created_at >= now() - interval '24 hours'
      order by created_at desc
      limit 3
    `,
    sql`
      select count(*)::int as count from notifications
      where business_id = ${businessId}
        and recipient_team_member_id is not distinct from ${recipientTeamMemberId}::uuid
        and created_at >= now() - interval '24 hours'
    `,
  ]);

  const items: (DailyBriefItem & { dueDate: string })[] = [
    ...(taskRows as unknown as TaskRow[]).map((r) => ({
      id: `task:${r.id}`,
      label: r.title,
      link: "/todos",
      kind: "task" as const,
      // due_date is a Postgres `date` column — the neon-serverless client
      // parses it into a JS Date, not the plain "YYYY-MM-DD" string its
      // column type suggests (same gotcha as meeting_notes.meeting_date,
      // see MeetingNotesSection.tsx), so it has to go through
      // formatDateInput before it can be compared against `today` as a
      // string.
      dueDate: formatDateInput(r.due_date),
    })),
    ...(followUpRows as unknown as FollowUpRow[]).map((r) => ({
      id: `follow-up:${r.id}`,
      label: r.label,
      link: followUpLink(r),
      kind: "follow-up" as const,
      dueDate: formatDateInput(r.date),
    })),
  ];

  const overdue = items.filter((i) => i.dueDate < today).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const dueToday = items.filter((i) => i.dueDate === today);
  const upcoming = items
    .filter((i) => i.dueDate > today)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
    .slice(0, UPCOMING_LIMIT);

  return {
    overdue: overdue.slice(0, BUCKET_LIMIT),
    dueToday: dueToday.slice(0, BUCKET_LIMIT),
    upcoming,
    recentActivity: (activityRows as unknown as { message: string }[]).map((r) => r.message),
    recentActivityCount: Number((activityCountRows[0] as Record<string, unknown>).count),
  };
}

const TO_INVOICE_LIMIT = 8;

/** The owner's "Ready to invoice" reminder lines — work marked ready but not yet billed, longest-waiting first. */
async function getReadyToInvoiceItems(businessId: string, today: string): Promise<{ label: string; link: string; dueDate: string }[]> {
  const items = await listWorkItems(businessId, ["READY_TO_INVOICE"], { limit: TO_INVOICE_LIMIT });
  return items.map((item) => {
    const days = daysSince(item.statusChangedAt ?? item.createdAt, today);
    const waiting = days === 0 ? "ready today" : `ready ${days} ${days === 1 ? "day" : "days"}`;
    return {
      label: `${item.clientName} — ${item.label} · ${formatCurrency(item.amount)} (${waiting})`,
      link: "/billing",
      dueDate: today,
    };
  });
}

/** The owner's quote follow-up lines — sent quotes with no answer past the workspace's threshold, or past their valid-until date. */
async function getQuotesToFollowUp(businessId: string, today: string): Promise<{ label: string; link: string; dueDate: string }[]> {
  const rows = await sql`select quote_follow_up_days from businesses where id = ${businessId}`;
  const minDays = Number((rows[0] as Record<string, unknown> | undefined)?.quote_follow_up_days ?? QUOTE_FOLLOW_UP_DAYS);
  const quotes = await listStaleQuotes(businessId, today, minDays);
  return quotes.slice(0, TO_INVOICE_LIMIT).map((q) => ({
    label: `${q.clientName} — ${q.label} · ${formatCurrency(q.value)} (${q.pastValidUntil ? "past valid-until date" : `sent ${q.daysSent} ${q.daysSent === 1 ? "day" : "days"} ago`})`,
    link: "/billing?view=quotes",
    dueDate: today,
  }));
}

/** Assembles and sends one recipient's Daily Brief — the shared step between the hourly cron sweep (api/cron/daily-brief) and the "send me a test brief" button in Settings > Notifications. Not preference-gated itself; callers decide who's eligible before reaching here. */
export async function sendDailyBriefToRecipient(
  businessId: string,
  today: string,
  recipient: { teamMemberId: string | null; email: string; name: string }
): Promise<void> {
  const data = await getDailyBriefItems(businessId, recipient.teamMemberId, today);
  // Client billing is owner-only, same as everywhere else in the app.
  const isOwner = recipient.teamMemberId === null;
  const [toInvoice, quotesToFollowUp] = isOwner
    ? await Promise.all([getReadyToInvoiceItems(businessId, today), getQuotesToFollowUp(businessId, today)])
    : [[], []];
  await sendDailyBriefEmail({
    toInvoice,
    quotesToFollowUp,
    to: recipient.email,
    recipientName: recipient.name,
    today,
    overdue: data.overdue,
    dueToday: data.dueToday,
    upcoming: data.upcoming,
    recentActivity: data.recentActivity,
    recentActivityCount: data.recentActivityCount,
  });
}
