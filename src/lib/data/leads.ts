import { sql } from "@/lib/db";
import { companyLogoUrl } from "@/lib/companyLogo";
import { listTasks } from "@/lib/data/todos";
import { listFollowUpsForLead } from "@/lib/data/followups";
import { listMeetingNotes } from "@/lib/data/meetingnotes";
import { listDocumentsForLead } from "@/lib/data/documents";
import { createClient } from "@/lib/data/clients";
import type { EntityColor, Lead, LeadNote, LeadStatus, LeadWithRelations } from "@/lib/types";

function mapLead(row: Record<string, unknown>): Lead {
  return {
    id: row.id as string,
    companyName: row.company_name as string,
    contactName: row.contact_name as string | null,
    contactEmail: row.contact_email as string | null,
    contactPhone: row.contact_phone as string | null,
    status: row.status as LeadStatus,
    estimatedValue: row.estimated_value as string | null,
    workTypeId: row.work_type_id as string | null,
    workTypeName: (row.work_type_name as string | null) ?? null,
    workTypeOther: row.work_type_other as string | null,
    sourceId: row.source_id as string | null,
    sourceName: (row.source_name as string | null) ?? null,
    sourceOther: row.source_other as string | null,
    logoUrl: companyLogoUrl(row.logo_path),
    color: row.color as EntityColor | null,
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
    convertedClientId: row.converted_client_id as string | null,
    leadOwnerTeamMemberId: (row.lead_owner_team_member_id as string | null) ?? null,
    leadOwnerName: (row.lead_owner_name as string | null) ?? null,
    leadOwnerColor: (row.lead_owner_color as EntityColor | null) ?? null,
    referredByPartnerId: (row.referred_by_partner_id as string | null) ?? null,
    referredByPartnerName: (row.referred_by_partner_name as string | null) ?? null,
    referredByPartnerColor: (row.referred_by_partner_color as EntityColor | null) ?? null,
    hot: row.hot as boolean,
    archivedAt: (row.archived_at as string | null) ?? null,
  };
}

function mapNote(row: Record<string, unknown>): LeadNote {
  return {
    id: row.id as string,
    leadId: row.lead_id as string,
    body: row.body as string,
    createdAt: row.created_at as string,
    authorTeamMemberId: (row.author_team_member_id as string | null) ?? null,
    authorName: (row.author_name as string | null) ?? null,
  };
}

export interface LeadFilters {
  status?: LeadStatus;
  /** Multi-select: leads whose source_id is any of these. Undefined/empty = no restriction. */
  sourceIds?: string[];
  /** Multi-select: leads whose lead_owner_team_member_id is any of these. Undefined/empty (with includeUnassignedOwner falsy) = no restriction. */
  leadOwnerIds?: string[];
  /** Include leads with no lead owner set — combines with leadOwnerIds (OR'd together), not a replacement for it. */
  includeUnassignedOwner?: boolean;
  /**
   * Leads that have already been converted to a client are, from this point
   * on, worked on as a client — they default to hidden everywhere a lead
   * list is used to pick something to act on (the leads page, entity
   * selectors, etc). Pass "include" for views that need full history, like
   * the data export.
   */
  converted?: "exclude" | "include";
  /**
   * Leads marked LOST default to hidden the same way converted leads do —
   * they're not being actively worked, but stay around for the Lost leads
   * drawer in case the deal comes back. Pass true for views that need full
   * history, like the data export.
   */
  includeLost?: boolean;
  /**
   * Archived leads (archived_at set) default to hidden the same way — shelved
   * for later, surfaced via the Archived leads drawer. Pass true for views
   * that need full history, like the data export.
   */
  includeArchived?: boolean;
  /** Matches against company name or contact name (case-insensitive, substring). */
  search?: string;
  limit?: number;
  offset?: number;
}

export async function listLeads(
  businessId: string,
  filters: LeadFilters = {}
): Promise<(Lead & { nextFollowUpDate: string | null })[]> {
  const sourceIds = filters.sourceIds && filters.sourceIds.length > 0 ? filters.sourceIds : null;
  const leadOwnerIds = filters.leadOwnerIds && filters.leadOwnerIds.length > 0 ? filters.leadOwnerIds : null;
  const includeUnassignedOwner = filters.includeUnassignedOwner ?? false;
  const searchPattern = filters.search ? `%${filters.search}%` : null;
  const rows = await sql`
    select l.*, wt.name as work_type_name, ls.name as source_name, lo.name as lead_owner_name, lo.color as lead_owner_color,
      rp.company_name as referred_by_partner_name, rp.color as referred_by_partner_color, f.next_date as next_follow_up_date
    from leads l
    left join work_types wt on wt.id = l.work_type_id
    left join lead_sources ls on ls.id = l.source_id
    left join team_members lo on lo.id = l.lead_owner_team_member_id
    left join partners rp on rp.id = l.referred_by_partner_id
    left join (
      select lead_id, min(date) as next_date
      from follow_ups
      where status = 'UPCOMING' and business_id = ${businessId}
      group by lead_id
    ) f on f.lead_id = l.id
    where l.business_id = ${businessId}
      and (${filters.status ?? null}::lead_status is null or l.status = ${filters.status ?? null})
      and (${sourceIds}::uuid[] is null or l.source_id = any(${sourceIds}::uuid[]))
      and (
        (${leadOwnerIds}::uuid[] is null and not ${includeUnassignedOwner})
        or (${leadOwnerIds}::uuid[] is not null and l.lead_owner_team_member_id = any(${leadOwnerIds}::uuid[]))
        or (${includeUnassignedOwner} and l.lead_owner_team_member_id is null)
      )
      and (${filters.converted === "include"} or l.converted_client_id is null)
      and (${filters.includeLost === true} or l.status <> 'LOST')
      and (${filters.includeArchived === true} or l.archived_at is null)
      and (
        ${searchPattern}::text is null
        or l.company_name ilike ${searchPattern}
        or l.contact_name ilike ${searchPattern}
      )
    order by
      case when l.hot then 0 else 1 end asc,
      case when f.next_date is null then 1 else 0 end asc,
      f.next_date asc,
      l.created_at desc
    limit ${filters.limit ?? null}
    offset ${filters.offset ?? 0}
  `;
  return rows.map((row) => ({
    ...mapLead(row as Record<string, unknown>),
    nextFollowUpDate: (row as Record<string, unknown>).next_follow_up_date as string | null,
  }));
}

export async function listConvertedLeads(businessId: string): Promise<Lead[]> {
  const rows = await sql`
    select l.*, wt.name as work_type_name, ls.name as source_name,
      rp.company_name as referred_by_partner_name, rp.color as referred_by_partner_color
    from leads l
    left join work_types wt on wt.id = l.work_type_id
    left join lead_sources ls on ls.id = l.source_id
    left join partners rp on rp.id = l.referred_by_partner_id
    where l.business_id = ${businessId} and l.converted_client_id is not null
    order by l.updated_at desc
  `;
  return rows.map((row) => mapLead(row as Record<string, unknown>));
}

/** Leads marked LOST — hidden from the main leads list by default, surfaced only via the Lost leads drawer. */
export async function listLostLeads(businessId: string): Promise<Lead[]> {
  const rows = await sql`
    select l.*, wt.name as work_type_name, ls.name as source_name, lo.name as lead_owner_name, lo.color as lead_owner_color,
      rp.company_name as referred_by_partner_name, rp.color as referred_by_partner_color
    from leads l
    left join work_types wt on wt.id = l.work_type_id
    left join lead_sources ls on ls.id = l.source_id
    left join team_members lo on lo.id = l.lead_owner_team_member_id
    left join partners rp on rp.id = l.referred_by_partner_id
    where l.business_id = ${businessId} and l.status = 'LOST' and l.archived_at is null
    order by l.updated_at desc
  `;
  return rows.map((row) => mapLead(row as Record<string, unknown>));
}

/** Archived leads (not converted) — hidden from the main leads list, surfaced only via the Archived leads drawer. Most recently archived first. */
export async function listArchivedLeads(businessId: string): Promise<Lead[]> {
  const rows = await sql`
    select l.*, wt.name as work_type_name, ls.name as source_name, lo.name as lead_owner_name, lo.color as lead_owner_color,
      rp.company_name as referred_by_partner_name, rp.color as referred_by_partner_color
    from leads l
    left join work_types wt on wt.id = l.work_type_id
    left join lead_sources ls on ls.id = l.source_id
    left join team_members lo on lo.id = l.lead_owner_team_member_id
    left join partners rp on rp.id = l.referred_by_partner_id
    where l.business_id = ${businessId} and l.archived_at is not null and l.converted_client_id is null
    order by l.archived_at desc
  `;
  return rows.map((row) => mapLead(row as Record<string, unknown>));
}

export interface LeadPipelineSummary {
  /** NEW + CONTACTED combined — leads not yet actively worked. */
  newCount: number;
  proposalCount: number;
  negotiatingCount: number;
  /** WON leads whose status changed this calendar month. */
  wonCount: number;
  /** Sum of estimated_value across all unresolved (non-WON, non-LOST) leads. */
  pipelineValue: number;
}

/** Lead counts by pipeline stage + total active pipeline value, for the dashboard. */
export async function getLeadPipelineSummary(businessId: string, today: string): Promise<LeadPipelineSummary> {
  const monthStart = `${today.slice(0, 7)}-01`;
  const rows = await sql`
    select
      count(*) filter (where status in ('NEW', 'CONTACTED')) as new_count,
      count(*) filter (where status = 'PROPOSAL_SENT') as proposal_count,
      count(*) filter (where status = 'NEGOTIATING') as negotiating_count,
      count(*) filter (where status = 'WON' and updated_at >= ${monthStart}::date) as won_count,
      coalesce(sum(estimated_value) filter (where status in ('NEW', 'CONTACTED', 'PROPOSAL_SENT', 'NEGOTIATING')), 0) as pipeline_value
    from leads
    where business_id = ${businessId}
      -- Archived leads are shelved, not in the active pipeline; WON leads stay counted regardless.
      and (archived_at is null or status = 'WON')
  `;
  const row = rows[0] as Record<string, unknown>;
  return {
    newCount: Number(row.new_count),
    proposalCount: Number(row.proposal_count),
    negotiatingCount: Number(row.negotiating_count),
    wonCount: Number(row.won_count),
    pipelineValue: Number(row.pipeline_value),
  };
}

/** Whether `leadId` belongs to `businessId` — the tenant-isolation check for lead-scoped actions with no other access-list concept. */
export async function leadBelongsToBusiness(leadId: string, businessId: string): Promise<boolean> {
  const rows = await sql`select 1 from leads where id = ${leadId} and business_id = ${businessId}`;
  return rows.length > 0;
}

export async function getLead(id: string, businessId: string): Promise<LeadWithRelations | null> {
  const [leadRows, noteRows, tasks, followUps, meetingNotes, documents] = await Promise.all([
    sql`
      select l.*, wt.name as work_type_name, ls.name as source_name, lo.name as lead_owner_name, lo.color as lead_owner_color,
        rp.company_name as referred_by_partner_name, rp.color as referred_by_partner_color
      from leads l
      left join work_types wt on wt.id = l.work_type_id
      left join lead_sources ls on ls.id = l.source_id
      left join team_members lo on lo.id = l.lead_owner_team_member_id
      left join partners rp on rp.id = l.referred_by_partner_id
      where l.id = ${id} and l.business_id = ${businessId}
    `,
    sql`
      select n.*, tm.name as author_name
      from lead_notes n
      left join team_members tm on tm.id = n.author_team_member_id
      where n.lead_id = ${id} and n.business_id = ${businessId}
      order by n.created_at desc
    `,
    listTasks(businessId, { leadId: id, includeExternal: true }),
    listFollowUpsForLead(id, businessId),
    listMeetingNotes(businessId, { leadId: id }),
    listDocumentsForLead(id, businessId),
  ]);
  if (leadRows.length === 0) return null;
  return {
    ...mapLead(leadRows[0] as Record<string, unknown>),
    notes: noteRows.map((r) => mapNote(r as Record<string, unknown>)),
    tasks,
    followUps,
    meetingNotes,
    documents,
  };
}

export interface LeadInput {
  companyName: string;
  contactName?: string | null;
  contactEmail?: string | null;
  contactPhone?: string | null;
  status: LeadStatus;
  estimatedValue?: number | null;
  workTypeId?: string | null;
  workTypeOther?: string | null;
  sourceId?: string | null;
  sourceOther?: string | null;
  color?: EntityColor | null;
  leadOwnerTeamMemberId?: string | null;
  referredByPartnerId?: string | null;
}

export async function createLead(businessId: string, input: LeadInput): Promise<Lead> {
  const rows = await sql`
    insert into leads (business_id, company_name, contact_name, contact_email, contact_phone, status, estimated_value, work_type_id, work_type_other, source_id, source_other, color, lead_owner_team_member_id, referred_by_partner_id)
    values (
      ${businessId}, ${input.companyName}, ${input.contactName ?? null}, ${input.contactEmail ?? null}, ${input.contactPhone ?? null},
      ${input.status}, ${input.estimatedValue ?? null}, ${input.workTypeId ?? null}, ${input.workTypeOther ?? null},
      ${input.sourceId ?? null}, ${input.sourceOther ?? null}, ${input.color ?? null}, ${input.leadOwnerTeamMemberId ?? null},
      ${input.referredByPartnerId ?? null}
    )
    returning *
  `;
  return mapLead(rows[0] as Record<string, unknown>);
}

/**
 * Updates a lead. If the status is being changed to WON and the lead
 * hasn't already been converted, automatically creates a Client record
 * pre-filled from the lead (company/contact info, work type, notes) and
 * links it back to the lead. Returns the new client's id when a
 * conversion happened, so the caller can surface a confirmation.
 */
export async function updateLead(
  id: string,
  businessId: string,
  input: LeadInput,
  today: string
): Promise<{ convertedClientId: string | null }> {
  const existingRows = await sql`select status, converted_client_id from leads where id = ${id} and business_id = ${businessId}`;
  const existing = existingRows[0] as Record<string, unknown> | undefined;
  const wasAlreadyConverted = Boolean(existing?.converted_client_id);

  await sql`
    update leads set
      company_name = ${input.companyName},
      contact_name = ${input.contactName ?? null},
      contact_email = ${input.contactEmail ?? null},
      contact_phone = ${input.contactPhone ?? null},
      status = ${input.status},
      estimated_value = ${input.estimatedValue ?? null},
      work_type_id = ${input.workTypeId ?? null},
      work_type_other = ${input.workTypeOther ?? null},
      source_id = ${input.sourceId ?? null},
      source_other = ${input.sourceOther ?? null},
      color = ${input.color ?? null},
      lead_owner_team_member_id = ${input.leadOwnerTeamMemberId ?? null},
      referred_by_partner_id = ${input.referredByPartnerId ?? null},
      updated_at = now()
    where id = ${id} and business_id = ${businessId}
  `;

  if (input.status === "WON" && !wasAlreadyConverted) {
    const clientId = await convertLeadToClient(id, businessId, today);
    return { convertedClientId: clientId };
  }

  return { convertedClientId: null };
}

export async function setLeadColor(id: string, businessId: string, color: EntityColor | null): Promise<void> {
  await sql`update leads set color = ${color}, updated_at = now() where id = ${id} and business_id = ${businessId}`;
}

/** Archives (archived=true) or unarchives a lead. Leaves status untouched, so an unarchived lead returns at the stage it was shelved at. */
export async function setLeadArchived(id: string, businessId: string, archived: boolean): Promise<void> {
  await sql`
    update leads set
      archived_at = case when ${archived} then coalesce(archived_at, now()) else null end,
      updated_at = now()
    where id = ${id} and business_id = ${businessId}
  `;
}

export async function setLeadHot(id: string, businessId: string, hot: boolean): Promise<void> {
  await sql`update leads set hot = ${hot}, updated_at = now() where id = ${id} and business_id = ${businessId}`;
}

/** Creates a Client from a lead's current data, copies its notes, and links the two. */
export async function convertLeadToClient(leadId: string, businessId: string, today: string): Promise<string> {
  const leadRows = await sql`select * from leads where id = ${leadId} and business_id = ${businessId}`;
  if (leadRows.length === 0) throw new Error("Lead not found");
  const lead = mapLead(leadRows[0] as Record<string, unknown>);

  const client = await createClient(
    businessId,
    {
      companyName: lead.companyName,
      contactName: lead.contactName,
      contactEmail: lead.contactEmail,
      contactPhone: lead.contactPhone,
      type: "PROJECT",
      status: "ACTIVE",
      rate: lead.estimatedValue ? Number(lead.estimatedValue) : 0,
      workTypeId: lead.workTypeId,
      workTypeOther: lead.workTypeOther,
      color: lead.color,
    },
    today
  );

  await sql`update leads set converted_client_id = ${client.id}, updated_at = now() where id = ${leadId} and business_id = ${businessId}`;
  // The new client shares the lead's logo file (see isCompanyLogoPathInUse — it's only deleted once nothing points at it).
  await sql`
    update clients set logo_path = (select logo_path from leads where id = ${leadId} and business_id = ${businessId})
    where id = ${client.id} and business_id = ${businessId}
  `;

  // Same reasoning as convertProspectToLead: follow-ups are open items, not
  // history, so they move to the new client rather than staying attached to
  // a lead that's no longer the thing being worked.
  await sql`
    update follow_ups set client_id = ${client.id}, lead_id = null, updated_at = now()
    where lead_id = ${leadId} and business_id = ${businessId}
  `;

  await sql`insert into client_notes (client_id, business_id, body) values (${client.id}, ${businessId}, ${"Converted from lead — activity history below carried over."})`;

  const leadNotes = await sql`select body, created_at, author_team_member_id from lead_notes where lead_id = ${leadId} and business_id = ${businessId} order by created_at asc`;
  for (const note of leadNotes) {
    const n = note as Record<string, unknown>;
    await sql`
      insert into client_notes (client_id, business_id, body, created_at, author_team_member_id)
      values (${client.id}, ${businessId}, ${n.body as string}, ${n.created_at as string}, ${n.author_team_member_id as string | null})
    `;
  }

  return client.id;
}

/**
 * Permanently deletes a lead and everything attached to it. The child rows
 * are removed explicitly first, in one transaction, rather than left to
 * their `on delete cascade` FKs: these tables also carry a composite
 * (lead_id, business_id) FK with no delete action (migration 018), and
 * whether Postgres runs that check before or after the cascade depends on
 * constraint creation order, so in some databases the bare delete fails.
 * Returns the lead's logo path, if any, so the caller can clean it up.
 */
export async function deleteLead(id: string, businessId: string): Promise<{ logoPath: string | null }> {
  const rows = await sql`select logo_path from leads where id = ${id} and business_id = ${businessId}`;
  if (rows.length === 0) throw new Error("This lead no longer exists.");
  await sql.transaction([
    sql`delete from follow_ups where lead_id = ${id} and business_id = ${businessId}`,
    sql`delete from meeting_notes where lead_id = ${id} and business_id = ${businessId}`,
    sql`delete from time_entries where lead_id = ${id} and business_id = ${businessId}`,
    sql`delete from fixed_costs where lead_id = ${id} and business_id = ${businessId}`,
    sql`delete from documents where lead_id = ${id} and business_id = ${businessId}`,
    sql`delete from leads where id = ${id} and business_id = ${businessId}`,
  ]);
  return { logoPath: ((rows[0] as Record<string, unknown>).logo_path as string | null) ?? null };
}

export async function addLeadNote(
  leadId: string,
  businessId: string,
  body: string,
  authorTeamMemberId: string | null
): Promise<void> {
  await sql`insert into lead_notes (lead_id, business_id, body, author_team_member_id) values (${leadId}, ${businessId}, ${body}, ${authorTeamMemberId})`;
}

export async function updateLeadNote(id: string, businessId: string, body: string): Promise<void> {
  await sql`update lead_notes set body = ${body} where id = ${id} and business_id = ${businessId}`;
}

/** Cheap single-column lookup — names the lead in a mention notification's message without loading the full record. */
export async function getLeadCompanyName(id: string, businessId: string): Promise<string | null> {
  const rows = await sql`select company_name from leads where id = ${id} and business_id = ${businessId}`;
  return rows[0] ? ((rows[0] as Record<string, unknown>).company_name as string) : null;
}
