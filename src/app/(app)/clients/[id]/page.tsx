import { notFound } from "next/navigation";
import {
  IdCard,
  CalendarClock,
  NotebookPen,
  FileText,
  StickyNote,
  DollarSign,
} from "lucide-react";
import { Image as ImageIcon } from "lucide-react";
import { getClient, listClients } from "@/lib/data/clients";
import { listLeads } from "@/lib/data/leads";
import { listCostEntries, listUnbilledTimeEntries } from "@/lib/data/costEntries";
import { listTeamMembers } from "@/lib/data/teamMembers";
import { listWorkCategories } from "@/lib/data/workCategories";
import { accessibleClientIdsFor, listAllClientAccess } from "@/lib/data/clientAccess";
import { requireCurrentUser, senderFirstName } from "@/lib/currentUser";
import { mentionOptions } from "@/lib/mentions";
import { activateClient, archiveClient, setClientColor } from "@/app/(app)/clients/actions";
import { Card } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/PageHeader";
import { AvatarChip } from "@/components/ui/AvatarChip";
import { CompanyLogoField } from "@/components/ui/CompanyLogoField";
import { PanelHeading } from "@/components/ui/PanelHeading";
import { RecordSectionTabs, type SectionTab } from "@/components/ui/RecordSectionTabs";
import { BackLink } from "@/components/ui/BackLink";
import { ClientStatusBadge, Badge } from "@/components/ui/Badge";
import { EntityColorPicker } from "@/components/ui/EntityColorPicker";
import { ClientForm } from "@/components/clients/ClientForm";
import { ClientLinks } from "@/components/clients/ClientLinks";
import { WorkItemsPanel } from "@/components/billing/WorkItemsPanel";
import { listTimeEntriesForWorkItems } from "@/lib/data/billing";
import { FollowUpsList } from "@/components/FollowUpsList";
import { DeleteClientButton } from "@/components/clients/DeleteClientButton";
import { MeetingNotesSection } from "@/components/MeetingNotesSection";
import { EmailSection } from "@/components/EmailSection";
import { DocumentsSection } from "@/components/DocumentsSection";
import { CostSummarySection } from "@/components/CostSummarySection";
import { UnbilledHoursPanel } from "@/components/tracker/UnbilledHoursPanel";
import { ScopedTaskList } from "@/components/ScopedTaskList";
import { NotesLog } from "@/components/NotesLog";
import { formatCurrency, isDateInRange } from "@/lib/format";
import { isBilledStatus, quoteValue } from "@/lib/types";
import { listWorkTypes } from "@/lib/data/workTypes";
import { getBusinessToday } from "@/lib/data/businesses";
import { Button } from "@/components/ui/Button";
import { buildAssignOptions, selfId } from "@/lib/assign";

export default async function ClientDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ costFrom?: string; costTo?: string }>;
}) {
  const { id } = await params;
  const { costFrom, costTo } = await searchParams;
  const user = await requireCurrentUser();
  const isOwner = user.role === "OWNER";
  if (!isOwner) {
    const accessibleClientIds = await accessibleClientIdsFor(user);
    if (!accessibleClientIds?.includes(id)) notFound();
  }
  const [client, costEntries, unbilledEntries, workTypes, today, teamMembers, workCategories, allClients, leads, clientAccessMap] =
    await Promise.all([
      getClient(id, user.businessId),
      isOwner
        ? listCostEntries(user.businessId, { clientId: id, dateFrom: costFrom, dateTo: costTo })
        : Promise.resolve([]),
      // Not scoped by the costFrom/costTo report filter — old unbilled hours should still show up here to be invoiced even if the current date filter excludes them.
      isOwner ? listUnbilledTimeEntries(user.businessId, id) : Promise.resolve([]),
      listWorkTypes(user.businessId, { includeInactive: true }),
      getBusinessToday(user.businessId),
      // Needed for follow-up assignment (all roles), not just the owner-only Cost & Profitability section below.
      listTeamMembers(user.businessId),
      isOwner ? listWorkCategories(user.businessId) : Promise.resolve([]),
      isOwner ? listClients(user.businessId) : Promise.resolve([]),
      isOwner ? listLeads(user.businessId) : Promise.resolve([]),
      listAllClientAccess(user.businessId),
    ]);
  if (!client) notFound();
  const workItemTimeEntries = isOwner
    ? await listTimeEntriesForWorkItems(
        user.businessId,
        client.invoices.filter((i) => i.timeEntryCount > 0).map((i) => i.id)
      )
    : [];

  // Who can be @mentioned on this client's notes — only team members who
  // already have access to it, so a mention notification always links
  // somewhere the recipient can actually open.
  const accessTeamMemberIds = Object.entries(clientAccessMap)
    .filter(([, clientIds]) => clientIds.includes(id))
    .map(([teamMemberId]) => teamMemberId);
  const noteMentionOptions = mentionOptions(
    user,
    teamMembers.filter((t) => t.hasLogin),
    accessTeamMemberIds
  );

  const assignOptions = buildAssignOptions(user, teamMembers);
  const currentAssigneeId = selfId(user);

  const isArchived = client.status === "CHURNED";
  const boundArchiveClient = archiveClient.bind(null, id);
  const boundActivateClient = activateClient.bind(null, id);
  const owner = { type: "CLIENT" as const, clientId: id };

  // Same figures as the Billing tab's summary tiles, so the sidebar always
  // agrees with the work items listed there.
  const readyToInvoice = client.invoices.filter((i) => i.status === "READY_TO_INVOICE");
  const readyToInvoiceTotal = readyToInvoice.reduce((sum, i) => sum + Number(i.amount), 0);
  const inProgressTotal = client.invoices
    .filter((i) => i.status === "NOT_INVOICED" && i.periodMonth === null)
    .reduce((sum, i) => sum + Number(i.amount), 0);
  const openQuotes = client.invoices.filter((i) => i.status === "QUOTE_DRAFT" || i.status === "QUOTE_SENT");
  const openQuoteTotal = openQuotes.reduce((sum, i) => sum + quoteValue(i), 0);

  // The record's own details — its own tab, so the section menu sits right under the header.
  const detailsContent = (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <div className="lg:col-span-2 space-y-6">
        <Card className="p-6">
          <PanelHeading icon={IdCard} tone="slate" title="Core information" />
          <ClientForm
            key={client.updatedAt}
            client={client}
            workTypes={workTypes}
            submitLabel="Save changes"
            variant="compact"
            hideRate={!isOwner}
          />
        </Card>
      </div>

      <div className="space-y-6">
        <Card className="p-6">
          <PanelHeading icon={ImageIcon} tone="slate" title="Company logo" />
          <CompanyLogoField
            kind="client"
            id={id}
            name={client.companyName}
            color={client.color}
            logoUrl={client.logoUrl}
          />
        </Card>
        {isOwner && (
          <Card className="p-6">
            <PanelHeading icon={DollarSign} tone="sage" title="Billing" />
            <div className="grid grid-cols-2 gap-3">
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-navy-500">Ready to invoice</p>
                <p
                  className={
                    readyToInvoiceTotal > 0
                      ? "font-heading text-xl text-burnt-600 mt-0.5"
                      : "font-heading text-xl text-navy-900 mt-0.5"
                  }
                >
                  {formatCurrency(readyToInvoiceTotal)}
                </p>
                {readyToInvoice.length > 0 && (
                  <p className="text-xs text-navy-400">
                    {readyToInvoice.length} {readyToInvoice.length === 1 ? "item" : "items"}
                  </p>
                )}
              </div>
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-navy-500">In progress</p>
                <p className="font-heading text-xl text-navy-900 mt-0.5">{formatCurrency(inProgressTotal)}</p>
              </div>
              {openQuotes.length > 0 && (
                <div>
                  <p className="text-xs font-medium uppercase tracking-wide text-navy-500">Open quotes</p>
                  <p className="font-heading text-xl text-navy-900 mt-0.5">{formatCurrency(openQuoteTotal)}</p>
                  <p className="text-xs text-navy-400">
                    {openQuotes.length} {openQuotes.length === 1 ? "quote" : "quotes"}
                  </p>
                </div>
              )}
            </div>
          </Card>
        )}

        <EmailSection
          contactEmail={client.contactEmail}
          contactName={client.contactName}
          companyName={client.companyName}
        />
      </div>
    </div>
  );

  const clientSectionTabs: SectionTab[] = [
    {
      key: "details",
      label: "Client info",
      icon: <IdCard size={15} />,
      color: "navy",
      count: 0,
      content: detailsContent,
    },
    {
      key: "follow-ups",
      label: "Tasks & Follow-ups",
      icon: <CalendarClock size={15} />,
      color: "burnt",
      count: client.followUps.length + client.tasks.length,
      content: (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <ScopedTaskList
            owner={owner}
            tasks={client.tasks}
            today={today}
            assignOptions={assignOptions}
            currentAssigneeId={currentAssigneeId}
          />
          <FollowUpsList
            owner={{ clientId: id }}
            followUps={client.followUps}
            today={today}
            assignOptions={assignOptions}
            currentAssigneeId={currentAssigneeId}
          />
        </div>
      ),
    },
    {
      key: "meetings-notes",
      label: "Meeting Notes",
      icon: <NotebookPen size={15} />,
      color: "violet",
      count: client.meetingNotes.length,
      content: (
        <MeetingNotesSection
          owner={owner}
          notes={client.meetingNotes}
          today={today}
          senderFirstName={senderFirstName(user)}
          defaultTimezone={user.business.timezone}
        />
      ),
    },
    {
      key: "documents",
      label: "Documents & Links",
      icon: <FileText size={15} />,
      color: "blue",
      count: client.documents.length + client.links.length,
      content: (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <DocumentsSection owner={{ clientId: id }} documents={client.documents} paired />
          <ClientLinks clientId={id} links={client.links} />
        </div>
      ),
    },
    {
      key: "discussion-notes",
      label: "Notes & Activity",
      icon: <StickyNote size={15} />,
      color: "slate",
      count: client.notes.length,
      content: <NotesLog notes={client.notes} kind="client" entityId={id} mentionables={noteMentionOptions} />,
    },
    ...(isOwner
      ? [
          {
            key: "finance",
            label: "Billing & Hours",
            icon: <DollarSign size={15} />,
            color: "gold" as const,
            count:
              client.invoices.filter((i) => i.status === "NOT_INVOICED" || i.status === "READY_TO_INVOICE").length +
              openQuotes.length,
            content: (
              <div className="space-y-5">
                <WorkItemsPanel
                  clientId={id}
                  items={client.invoices}
                  defaultHourlyRate={client.hourlyRate}
                  timeEntries={workItemTimeEntries}
                  today={today}
                  nudgeDays={user.business.readyToInvoiceNudgeDays}
                  quoteFollowUpDays={user.business.quoteFollowUpDays}
                  description={
                    client.type === "RECURRING"
                      ? "Each month's retainer is added automatically. Add hourly or project work any time, then mark it Ready to invoice when it's time to bill. Quotes you've sent move into billable work when accepted."
                      : "Track each piece of billable work, then mark it Ready to invoice when it's time to bill. Quotes you've sent move into billable work when accepted."
                  }
                />
                {unbilledEntries.length > 0 && (
                  <UnbilledHoursPanel clientId={id} entries={unbilledEntries} defaultRate={client.hourlyRate} />
                )}
                <details className="group rounded-2xl border border-navy-100 bg-white/60">
                  <summary className="cursor-pointer list-none px-5 py-3.5 text-sm font-medium text-navy-600 hover:text-navy-900">
                    <span className="mr-1.5 inline-block transition-transform group-open:rotate-90">›</span>
                    Time log &amp; costs
                    <span className="ml-2 text-xs font-normal text-navy-400">
                      {costEntries.length} {costEntries.length === 1 ? "entry" : "entries"}
                    </span>
                  </summary>
                  <div className="px-2 pb-2">
                <CostSummarySection
                  entries={costEntries}
                  clients={allClients}
                  leads={leads}
                  teamMembers={teamMembers}
                  workCategories={workCategories}
                  totalInvoiced={client.invoices
                    .filter((i) => isBilledStatus(i.status))
                    .filter((i) => isDateInRange(i.invoicedDate, costFrom, costTo))
                    .reduce((sum, i) => sum + Number(i.amount), 0)}
                  budgetedHours={client.budgetedHours}
                  reportHref={`/api/reports?${new URLSearchParams({
                    clientId: id,
                    summary: "1",
                    ...(costFrom ? { dateFrom: costFrom } : {}),
                    ...(costTo ? { dateTo: costTo } : {}),
                  }).toString()}`}
                  logHref={`/tracker?logTime=1&clientId=${id}`}
                  dateFrom={costFrom}
                  dateTo={costTo}
                />
                  </div>
                </details>
              </div>
            ),
          },
        ]
      : []),
  ];

  return (
    <div>
      <BackLink href="/clients" label="Back to clients" />
      <PageHeader
        media={
          <AvatarChip
            name={client.companyName}
            color={client.color}
            logoUrl={client.logoUrl}
            className="h-14 w-14 rounded-[16px] text-base"
          />
        }
        eyebrow="Client"
        title={client.companyName}
        description={client.contactName ?? undefined}
        meta={
          <div className="flex flex-wrap items-center gap-2">
            <EntityColorPicker color={client.color} onSelect={setClientColor.bind(null, id)} />
            <ClientStatusBadge status={client.status} />
            <Badge tone="navy">{client.type === "PROJECT" ? "Project-based" : "Recurring"}</Badge>
            {(client.workTypeName || client.workTypeOther) && (
              <Badge tone="burnt">{client.workTypeOther || client.workTypeName}</Badge>
            )}
          </div>
        }
        action={
          <div className="flex flex-col items-start gap-2 sm:items-end">
            <form action={isArchived ? boundActivateClient : boundArchiveClient}>
              <Button variant={isArchived ? "primary" : "secondary"} size="sm" type="submit">
                {isArchived ? "Activate client" : "Archive client"}
              </Button>
            </form>
            {isOwner && isArchived && <DeleteClientButton clientId={id} companyName={client.companyName} />}
          </div>
        }
      />

      <RecordSectionTabs storageKey="record-detail" tabs={clientSectionTabs} />
    </div>
  );
}
