"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import * as clients from "@/lib/data/clients";
import * as clientAccess from "@/lib/data/clientAccess";
import * as costEntries from "@/lib/data/costEntries";
import * as billing from "@/lib/data/billing";
import * as notifications from "@/lib/data/notifications";
import * as teamMembers from "@/lib/data/teamMembers";
import { getBusinessToday } from "@/lib/data/businesses";
import { formatDateInput } from "@/lib/format";
import { requireClientAccess, requireCurrentUser, requireOwner } from "@/lib/currentUser";
import { resolveAssignedTeamMemberId, selfId, actorDisplayName } from "@/lib/assign";
import { extractMentionIds } from "@/lib/mentions";
import { DOCUMENTS_BUCKET, deleteClientFiles, supabase } from "@/lib/storage";
import { newDocumentStoragePath } from "@/lib/data/documents";
import { MAX_DOCUMENT_SIZE_BYTES, isAllowedDocumentExtension } from "@/lib/documents";
import type { CurrentUser, EntityColor } from "@/lib/types";

const clientSchema = z.object({
  companyName: z.string().min(1, "Company name is required"),
  contactName: z.string().optional(),
  contactEmail: z.string().optional(),
  contactPhone: z.string().optional(),
  type: z.enum(["PROJECT", "RECURRING"]),
  status: z.enum(["ACTIVE", "PAUSED", "CHURNED"]),
  rate: z.coerce.number().min(0),
  hourlyRate: z.coerce.number().min(0).optional(),
  workTypeId: z.string().optional(),
  workTypeOther: z.string().optional(),
  startDate: z.string().optional(),
  budgetedHours: z.coerce.number().min(0).optional(),
  color: z.enum(["navy", "slate", "blue", "teal", "sage", "burnt", "gold", "brick", "rose", "violet"]).optional(),
});

/**
 * `fallback` covers team members editing a client with the rate fields
 * hidden (ClientForm's hideRate) — formData.get("rate")/("hourlyRate") is
 * null (never submitted) rather than an empty string, so without a
 * fallback the client's existing rate/hourlyRate would silently get
 * zeroed out by an unrelated edit.
 */
function parseClientForm(formData: FormData, fallback: { rate: number; hourlyRate: number | null } = { rate: 0, hourlyRate: null }) {
  const rate = formData.get("rate");
  const hourlyRate = formData.get("hourlyRate");
  const parsed = clientSchema.parse({
    companyName: formData.get("companyName"),
    contactName: formData.get("contactName") || undefined,
    contactEmail: formData.get("contactEmail") || undefined,
    contactPhone: formData.get("contactPhone") || undefined,
    type: formData.get("type"),
    status: formData.get("status"),
    rate: rate !== null ? rate || 0 : fallback.rate,
    hourlyRate: hourlyRate !== null ? hourlyRate || undefined : (fallback.hourlyRate ?? undefined),
    workTypeId: formData.get("workTypeId") || undefined,
    // Only ever submitted by the form when the "Other" fallback work type is selected.
    workTypeOther: formData.get("workTypeOther") || undefined,
    startDate: formData.get("startDate") || undefined,
    budgetedHours: formData.get("budgetedHours") || undefined,
    color: formData.get("color") || undefined,
  });
  return {
    ...parsed,
    hourlyRate: parsed.hourlyRate ?? null,
    contactName: parsed.contactName ?? null,
    contactEmail: parsed.contactEmail ?? null,
    contactPhone: parsed.contactPhone ?? null,
    workTypeId: parsed.workTypeId ?? null,
    workTypeOther: parsed.workTypeOther ?? null,
    startDate: parsed.startDate ?? null,
    budgetedHours: parsed.budgetedHours ?? null,
    color: parsed.color ?? null,
  };
}

export async function createClient(formData: FormData) {
  const user = await requireCurrentUser();
  const input = parseClientForm(formData);
  const client = await clients.createClient(user.businessId, input, await getBusinessToday(user.businessId));

  // Only owners see the "Give access to" checklist (team-member access is
  // owner-managed everywhere else too), so this is a no-op for a team
  // member's own submission — formData simply won't carry teamMemberId.
  if (user.role === "OWNER") {
    const teamMemberIds = formData.getAll("teamMemberId").map((v) => String(v));
    if (teamMemberIds.length > 0) {
      await clientAccess.grantClientAccess(client.id, user.businessId, teamMemberIds);
    }
  }

  revalidatePath("/clients");
  revalidatePath("/");
  redirect(`/clients/${client.id}`);
}

export async function updateClient(id: string, formData: FormData) {
  const user = await requireClientAccess(id);
  const needsFallback = formData.get("rate") === null || formData.get("hourlyRate") === null;
  const fallback = needsFallback ? await clients.getClientRate(id, user.businessId) : { rate: 0, hourlyRate: null };
  const input = parseClientForm(formData, fallback);
  await clients.updateClient(id, user.businessId, input, await getBusinessToday(user.businessId));
  revalidatePath(`/clients/${id}`);
  revalidatePath("/clients");
  revalidatePath("/");
}

export async function archiveClient(id: string) {
  const user = await requireClientAccess(id);
  await clients.setClientStatus(id, user.businessId, "CHURNED");
  revalidatePath(`/clients/${id}`);
  revalidatePath("/clients");
  revalidatePath("/");
}

export async function activateClient(id: string) {
  const user = await requireClientAccess(id);
  await clients.setClientStatus(id, user.businessId, "ACTIVE");
  revalidatePath(`/clients/${id}`);
  revalidatePath("/clients");
  revalidatePath("/");
}

/**
 * Owner-only, and only once a client is archived (enforced again in
 * clients.deleteClient) — same "must be suspended first" precondition as
 * the platform admin's deleteWorkspacePermanently, scaled down to one
 * client. Storage cleanup failures are logged rather than thrown so an
 * already-missing or unreachable file never blocks the record itself from
 * being deleted.
 */
export async function deleteClientPermanently(id: string) {
  const user = await requireOwnerClientAccess(id);
  try {
    await deleteClientFiles(user.businessId, id);
  } catch (err) {
    console.error(`Failed to clean up storage for deleted client ${id}`, err);
  }
  await clients.deleteClient(id, user.businessId);
  // No revalidatePath here: in a Server Action it re-renders the *current*
  // route in the same response, which is the record just deleted — its page
  // calls notFound() and the action rejects with a generic Server Components
  // error. The delete button navigates away with router.push instead, and
  // the destination list is dynamic (client stale time 0), so it loads fresh.
}

export async function setClientColor(id: string, color: EntityColor | null) {
  const user = await requireClientAccess(id);
  await clients.setClientColor(id, user.businessId, color);
  revalidatePath(`/clients/${id}`);
  revalidatePath("/clients");
  revalidatePath("/");
}

/** Fires a "mentioned you" notification for each valid @mention in a note body — never for a self-mention, and only for team members who actually exist in this business (a raw @[Name](id) token in a direct POST could otherwise be forged). Mirrors notifyTaskAssignee in actions/tasks.ts. */
async function notifyMentionedTeamMembers(user: CurrentUser, body: string, link: string, entityLabel: string) {
  const rawIds = extractMentionIds(body);
  if (rawIds.length === 0) return;
  const self = selfId(user);
  const validIds = new Set((await teamMembers.listTeamMembers(user.businessId)).map((t) => t.id));
  const recipients = new Set<string | null>();
  for (const raw of rawIds) {
    const recipientId = resolveAssignedTeamMemberId(raw, user);
    if (recipientId === self) continue;
    if (recipientId !== null && !validIds.has(recipientId)) continue;
    recipients.add(recipientId);
  }
  await Promise.all(
    [...recipients].map((recipientId) =>
      notifications.createNotification(
        user.businessId,
        recipientId,
        "MENTION",
        `${actorDisplayName(user)} mentioned you in a note on ${entityLabel}`,
        link
      )
    )
  );
}

export async function addClientNote(clientId: string, formData: FormData) {
  const user = await requireClientAccess(clientId);
  const body = String(formData.get("body") ?? "").trim();
  if (!body) return;
  await clients.addClientNote(clientId, user.businessId, body, selfId(user));
  const companyName = await clients.getClientCompanyName(clientId, user.businessId);
  await notifyMentionedTeamMembers(user, body, `/clients/${clientId}`, companyName ?? "a client");
  revalidatePath(`/clients/${clientId}`);
}

export async function updateClientNote(clientId: string, noteId: string, formData: FormData) {
  const user = await requireClientAccess(clientId);
  const body = String(formData.get("body") ?? "").trim();
  if (!body) return;
  await clients.updateClientNote(noteId, user.businessId, body);
  revalidatePath(`/clients/${clientId}`);
}

export async function addClientLink(clientId: string, formData: FormData) {
  const user = await requireClientAccess(clientId);
  const label = String(formData.get("label") ?? "").trim();
  const url = String(formData.get("url") ?? "").trim();
  if (!label || !url) return;
  await clients.addClientLink(clientId, user.businessId, label, url);
  revalidatePath(`/clients/${clientId}`);
}

export async function deleteClientLink(clientId: string, linkId: string) {
  const user = await requireClientAccess(clientId);
  await clients.deleteClientLink(linkId, user.businessId);
  revalidatePath(`/clients/${clientId}`);
}

const invoiceSchema = z.object({
  label: z.string().min(1, "Label is required"),
  invoiceType: z.enum(["FIXED", "HOURLY"]),
  amount: z.coerce.number().min(0).optional(),
  hours: z.coerce.number().min(0).optional(),
  hourlyRate: z.coerce.number().min(0).optional(),
  estimatedHours: z.coerce.number().min(0).optional(),
  description: z.string().optional(),
  invoiceRef: z.string().trim().optional(),
  status: z.enum([
    "QUOTE_DRAFT",
    "QUOTE_SENT",
    "QUOTE_DECLINED",
    "QUOTE_EXPIRED",
    "ACCEPTED",
    "NOT_INVOICED",
    "READY_TO_INVOICE",
    "INVOICED",
    "PAID",
  ]),
  invoicedDate: z.string().optional(),
  paidDate: z.string().optional(),
  quoteSentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  quoteValidUntil: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

function parseInvoiceForm(formData: FormData) {
  const parsed = invoiceSchema.parse({
    label: formData.get("label"),
    invoiceType: formData.get("invoiceType") || "FIXED",
    amount: formData.get("amount") || undefined,
    hours: formData.get("hours") || undefined,
    hourlyRate: formData.get("hourlyRate") || undefined,
    estimatedHours: formData.get("estimatedHours") || undefined,
    description: formData.get("description") || undefined,
    invoiceRef: formData.get("invoiceRef") || undefined,
    status: formData.get("status") || "NOT_INVOICED",
    invoicedDate: formData.get("invoicedDate") || undefined,
    paidDate: formData.get("paidDate") || undefined,
    quoteSentDate: formData.get("quoteSentDate") || undefined,
    quoteValidUntil: formData.get("quoteValidUntil") || undefined,
  });
  // Accepted-but-not-started work is still priced like its quote: no billable hours yet.
  const isQuote = parsed.status.startsWith("QUOTE_") || parsed.status === "ACCEPTED";

  const shared = {
    label: parsed.label,
    description: parsed.description ?? null,
    invoiceRef: parsed.invoiceRef || null,
    estimatedHours: parsed.estimatedHours ?? null,
    status: parsed.status,
    invoicedDate: parsed.invoicedDate ?? null,
    paidDate: parsed.paidDate ?? null,
    quoteSentDate: parsed.quoteSentDate ?? null,
    quoteValidUntil: parsed.quoteValidUntil ?? null,
  };

  if (parsed.invoiceType === "HOURLY") {
    // Hours can be left blank while work is just starting — the item then
    // sits at $0 until billable hours are filled in. A quote has no billable
    // hours yet: an hourly quote is its estimated hours × rate.
    const hours = isQuote ? null : (parsed.hours ?? null);
    const hourlyRate = parsed.hourlyRate ?? 0;
    return { ...shared, invoiceType: "HOURLY" as const, hours, hourlyRate, amount: (hours ?? 0) * hourlyRate };
  }

  return { ...shared, invoiceType: "FIXED" as const, hours: null, hourlyRate: null, amount: parsed.amount ?? 0 };
}

/**
 * The invoice form lets someone set status to INVOICED/PAID without ever
 * touching the separate invoicedDate/paidDate fields — without this, that
 * invoice would have no date to attribute revenue to (the whole revenue
 * feature keys off invoicedDate). Defaults each date to today the moment its
 * status is reached, but never overwrites an already-set date.
 */
function backfillInvoiceDates<
  T extends { status: string; invoicedDate: string | null; paidDate: string | null; quoteSentDate: string | null },
>(
  input: T,
  today: string
): T {
  const billed = input.status === "INVOICED" || input.status === "PAID";
  // Unbilled work (In progress / Ready to invoice) never carries billing
  // dates, and only PAID carries a paid date — same rule as setInvoiceStatus.
  const invoicedDate = billed ? input.invoicedDate || today : null;
  const paidDate = input.status === "PAID" ? input.paidDate || today : null;
  // A draft quote hasn't gone out; a sent one defaults to going out today.
  const quoteSentDate =
    input.status === "QUOTE_DRAFT" ? null : input.status === "QUOTE_SENT" ? input.quoteSentDate || today : input.quoteSentDate;
  return { ...input, invoicedDate, paidDate, quoteSentDate };
}

async function requireOwnerClientAccess(clientId: string) {
  const user = await requireOwner();
  if (!(await clients.clientBelongsToBusiness(clientId, user.businessId))) {
    throw new Error("You don't have access to that client.");
  }
  return user;
}

export async function addInvoice(clientId: string, formData: FormData) {
  const user = await requireOwnerClientAccess(clientId);
  const today = await getBusinessToday(user.businessId);
  const input = backfillInvoiceDates(parseInvoiceForm(formData), today);
  const workType = await clients.getClientWorkType(clientId, user.businessId);
  await clients.addInvoice(clientId, user.businessId, {
    ...input,
    workTypeId: workType?.workTypeId ?? null,
    workTypeOther: workType?.workTypeOther ?? null,
  });
  revalidateBilling(clientId);
}

/** Adds a work item from the cross-client Billing page, where the client is picked in the form itself rather than bound up front. */
export async function addWorkItemForClient(formData: FormData) {
  const clientId = String(formData.get("clientId") ?? "");
  if (!clientId) throw new Error("Pick a client for this work item.");
  await addInvoice(clientId, formData);
}

/**
 * One-click status change (Draft quote → Quote sent → accepted: In progress
 * → Ready to invoice → Invoiced → Paid)
 * from the Billing views — see setInvoiceStatus for how the invoiced/paid
 * dates follow the status.
 */
export async function setWorkItemStatus(clientId: string, invoiceId: string, status: string) {
  const user = await requireOwnerClientAccess(clientId);
  const parsed = invoiceSchema.shape.status.parse(status);
  const today = await getBusinessToday(user.businessId);
  await clients.setInvoiceStatus(invoiceId, user.businessId, parsed, today);
  revalidateBilling(clientId);
}

/**
 * Logs time straight onto an hourly work item from the Billing views. The
 * item's billable hours then come from its time log (see
 * billing.logTimeOnWorkItem / syncWorkItemHours). Only for unbilled hourly
 * items — once invoiced, an item's hours are history.
 */
export async function logTimeOnWorkItem(clientId: string, itemId: string, formData: FormData) {
  const user = await requireOwnerClientAccess(clientId);
  const item = await clients.getInvoice(itemId, user.businessId);
  if (!item || item.clientId !== clientId) throw new Error("That work item no longer exists.");
  if (item.invoiceType !== "HOURLY") throw new Error("Time can only be logged on hourly work items.");
  if (item.status === "INVOICED" || item.status === "PAID") {
    throw new Error("This work item has already been invoiced — add a new work item for more time.");
  }
  if (item.status.startsWith("QUOTE_")) {
    throw new Error("This is still a quote — accept it before logging time against it.");
  }
  if (item.status === "ACCEPTED") {
    throw new Error("This work hasn't started yet — use Start work before logging time against it.");
  }
  const parsed = z
    .object({
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date."),
      hours: z.coerce.number().gt(0, "Enter how many hours.").max(24, "That's more than a day — split it across dates."),
      description: z.string().trim().optional(),
    })
    .parse({
      date: formData.get("date"),
      hours: formData.get("hours"),
      description: formData.get("description") || undefined,
    });
  await billing.logTimeOnWorkItem(user.businessId, item, {
    date: parsed.date,
    hours: parsed.hours,
    description: parsed.description || null,
  });
  revalidateBilling(clientId);
  revalidatePath("/tracker");
}

/** Removes one time entry from a work item's time log, then re-syncs the item's hours. */
export async function deleteWorkItemTimeEntry(clientId: string, entryId: string) {
  const user = await requireOwnerClientAccess(clientId);
  const linkedItemId = await costEntries.deleteTimeEntry(entryId, user.businessId);
  await billing.syncWorkItemHours(user.businessId, [linkedItemId]);
  revalidateBilling(clientId);
  revalidatePath("/tracker");
}

function revalidateBilling(clientId: string) {
  revalidatePath(`/clients/${clientId}`);
  revalidatePath("/billing");
  revalidatePath("/invoices");
  revalidatePath("/");
}

/**
 * Generates one HOURLY invoice from a set of a client's unbilled billable
 * time entries and marks them billed (see migration 044) so they can't be
 * pulled into a second invoice later. The rate is whatever the owner
 * confirms on the "Generate invoice" panel — defaulted client-side from
 * the client's hourlyRate, but not re-derived here, since the owner may
 * deliberately override it for this batch.
 */
export async function generateHourlyInvoiceFromUnbilledHours(clientId: string, formData: FormData) {
  const user = await requireOwnerClientAccess(clientId);
  const selectedIds = formData.getAll("entryId").map((v) => String(v));
  const rate = Number(formData.get("rate"));
  if (selectedIds.length === 0) throw new Error("Select at least one unbilled entry.");
  if (!(rate > 0)) throw new Error("Enter a rate to bill these hours at.");

  // Re-derive from the unbilled set itself rather than trusting the
  // submitted hours — a stray/stale id, or one already billed by a
  // concurrent request, is silently dropped rather than double-billed.
  const unbilled = await costEntries.listUnbilledTimeEntries(user.businessId, clientId);
  const selected = unbilled.filter((e) => selectedIds.includes(e.id));
  if (selected.length === 0) throw new Error("Those entries are no longer unbilled — refresh and try again.");

  const totalHours = selected.reduce((sum, e) => sum + (e.hours ?? 0), 0);
  const amount = totalHours * rate;
  const dates = selected.map((e) => formatDateInput(e.date)).sort();
  const label = `Hourly — ${dates[0]} to ${dates[dates.length - 1]}`;

  const workType = await clients.getClientWorkType(clientId, user.businessId);
  const invoice = await clients.addInvoice(clientId, user.businessId, {
    label,
    amount,
    invoiceType: "HOURLY",
    hours: totalHours,
    hourlyRate: rate,
    estimatedHours: null,
    description: null,
    invoiceRef: null,
    // Bundling hours into an item means the work is done and waiting to be billed.
    status: "READY_TO_INVOICE",
    invoicedDate: null,
    paidDate: null,
    workTypeId: workType?.workTypeId ?? null,
    workTypeOther: workType?.workTypeOther ?? null,
  });
  await costEntries.markTimeEntriesBilled(user.businessId, clientId, selected.map((e) => e.id), invoice.id);

  revalidateBilling(clientId);
  revalidatePath("/tracker");
}

export async function updateInvoice(clientId: string, invoiceId: string, formData: FormData) {
  const user = await requireOwnerClientAccess(clientId);
  const today = await getBusinessToday(user.businessId);
  const input = backfillInvoiceDates(parseInvoiceForm(formData), today);
  await clients.updateInvoice(invoiceId, user.businessId, input, today);
  revalidateBilling(clientId);
}

export async function deleteInvoice(clientId: string, invoiceId: string) {
  const user = await requireOwnerClientAccess(clientId);
  const proposal = await clients.getInvoiceProposal(invoiceId, user.businessId);
  await clients.deleteInvoice(invoiceId, user.businessId);
  if (proposal) await supabase.storage.from(DOCUMENTS_BUCKET).remove([proposal.filePath]);
  revalidateBilling(clientId);
}

// --- Proposal documents on work items (migration 060) ---
//
// One optional file per work item, usually the proposal sent with a quote.
// Stored in the private client-documents bucket under
// businessId/clientId/proposals/, so deleting the client sweeps it up too
// (deleteClientFiles). Owner-only, like the rest of billing — which is why
// it isn't a row in `documents`, whose Uploads tab team members can see.

async function requireWorkItem(clientId: string, itemId: string) {
  const user = await requireOwnerClientAccess(clientId);
  const item = await clients.getInvoice(itemId, user.businessId);
  if (!item || item.clientId !== clientId) throw new Error("That work item no longer exists.");
  return user;
}

/** Attaches a proposal document to a work item, replacing any one already attached. */
export async function uploadWorkItemProposal(clientId: string, itemId: string, formData: FormData) {
  const user = await requireWorkItem(clientId, itemId);
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) throw new Error("Choose a file to attach.");
  if (!isAllowedDocumentExtension(file.name)) throw new Error("That file type isn't supported.");
  if (file.size > MAX_DOCUMENT_SIZE_BYTES) throw new Error("File is too large (25MB max).");

  const previous = await clients.getInvoiceProposal(itemId, user.businessId);
  const filePath = newDocumentStoragePath(user.businessId, `${clientId}/proposals`, file.name);
  const { error } = await supabase.storage
    .from(DOCUMENTS_BUCKET)
    .upload(filePath, file, { contentType: file.type || undefined });
  if (error) throw new Error(error.message);
  try {
    await clients.setInvoiceProposal(itemId, user.businessId, { fileName: file.name, filePath, fileSize: file.size });
  } catch (e) {
    // Don't leave an orphaned file behind if the row couldn't be updated.
    await supabase.storage.from(DOCUMENTS_BUCKET).remove([filePath]);
    throw e;
  }
  if (previous) await supabase.storage.from(DOCUMENTS_BUCKET).remove([previous.filePath]);
  revalidateBilling(clientId);
}

export async function removeWorkItemProposal(clientId: string, itemId: string) {
  const user = await requireWorkItem(clientId, itemId);
  const proposal = await clients.getInvoiceProposal(itemId, user.businessId);
  if (!proposal) return;
  await clients.setInvoiceProposal(itemId, user.businessId, null);
  await supabase.storage.from(DOCUMENTS_BUCKET).remove([proposal.filePath]);
  revalidateBilling(clientId);
}

/** A short-lived signed download link for a work item's proposal document. */
export async function getWorkItemProposalUrl(clientId: string, itemId: string): Promise<string> {
  const user = await requireWorkItem(clientId, itemId);
  const proposal = await clients.getInvoiceProposal(itemId, user.businessId);
  if (!proposal) throw new Error("No proposal is attached to this work item.");
  const { data, error } = await supabase.storage
    .from(DOCUMENTS_BUCKET)
    .createSignedUrl(proposal.filePath, 60, { download: proposal.fileName });
  if (error || !data) throw new Error(error?.message ?? "Could not create a download link.");
  return data.signedUrl;
}
