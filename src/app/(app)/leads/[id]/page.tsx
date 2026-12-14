import { notFound } from "next/navigation";
import {
  ArrowRight,
  IdCard,
  CalendarClock,
  NotebookPen,
  FileText,
  StickyNote,
  BarChart3,
  DollarSign,
} from "lucide-react";
import { Image as ImageIcon } from "lucide-react";
import { getLead, listLeads } from "@/lib/data/leads";
import { listClients } from "@/lib/data/clients";
import { listCostEntries } from "@/lib/data/costEntries";
import { listTeamMembers } from "@/lib/data/teamMembers";
import { listWorkCategories } from "@/lib/data/workCategories";
import { requireCurrentUser, senderFirstName } from "@/lib/currentUser";
import { mentionOptions } from "@/lib/mentions";
import { convertLeadToClient, setLeadColor } from "@/app/(app)/leads/actions";
import { DeleteLeadButton } from "@/components/leads/DeleteLeadButton";
import { ArchiveLeadButton } from "@/components/leads/ArchiveLeadButton";
import { Card } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/PageHeader";
import { AvatarChip } from "@/components/ui/AvatarChip";
import { CompanyLogoField } from "@/components/ui/CompanyLogoField";
import { PanelHeading } from "@/components/ui/PanelHeading";
import { RecordSectionTabs, type SectionTab } from "@/components/ui/RecordSectionTabs";
import { BackLink } from "@/components/ui/BackLink";
import { LeadStatusBadge, Badge } from "@/components/ui/Badge";
import { EntityColorPicker } from "@/components/ui/EntityColorPicker";
import { LeadForm } from "@/components/leads/LeadForm";
import { EmailSection } from "@/components/EmailSection";
import { CostSummarySection } from "@/components/CostSummarySection";
import { NotesLog } from "@/components/NotesLog";
import { FollowUpsList } from "@/components/FollowUpsList";
import { MeetingNotesSection } from "@/components/MeetingNotesSection";
import { DocumentsSection } from "@/components/DocumentsSection";
import { ScopedTaskList } from "@/components/ScopedTaskList";
import { Button, LinkButton } from "@/components/ui/Button";
import { SuccessBanner } from "@/components/ui/Toast";
import { formatCurrency, formatDate } from "@/lib/format";
import { listWorkTypes } from "@/lib/data/workTypes";
import { listLeadSources } from "@/lib/data/leadSources";
import { listPartners } from "@/lib/data/partners";
import { getBusinessToday } from "@/lib/data/businesses";
import { buildAssignOptions, selfId } from "@/lib/assign";
import Link from "next/link";

export default async function LeadDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ converted?: string; costFrom?: string; costTo?: string }>;
}) {
  const { id } = await params;
  const { converted, costFrom, costTo } = await searchParams;
  const user = await requireCurrentUser();
  const isOwner = user.role === "OWNER";
  const [lead, costEntries, workTypes, leadSources, today, teamMembers, allTeamMembers, workCategories, clients, allLeads, partners] =
    await Promise.all([
      getLead(id, user.businessId),
      isOwner
        ? listCostEntries(user.businessId, { leadId: id, dateFrom: costFrom, dateTo: costTo })
        : Promise.resolve([]),
      listWorkTypes(user.businessId, { includeInactive: true }),
      listLeadSources(user.businessId, { includeInactive: true }),
      getBusinessToday(user.businessId),
      // Needed for follow-up assignment (all roles), not just the owner-only Cost & Profitability section below.
      listTeamMembers(user.businessId),
      // Includes inactive members too, so the Lead Owner field can still show a since-archived owner rather than silently clearing it on save.
      listTeamMembers(user.businessId, { includeInactive: true }),
      isOwner ? listWorkCategories(user.businessId) : Promise.resolve([]),
      isOwner ? listClients(user.businessId) : Promise.resolve([]),
      isOwner ? listLeads(user.businessId) : Promise.resolve([]),
      isOwner ? listPartners(user.businessId) : Promise.resolve([]),
    ]);
  if (!lead) notFound();

  // Who can be @mentioned on this lead's notes — leads have no per-member
  // access list, so every active, login-enabled team member is eligible.
  const noteMentionOptions = mentionOptions(
    user,
    teamMembers.filter((t) => t.hasLogin),
    null
  );

  const assignOptions = buildAssignOptions(user, teamMembers);
  const currentAssigneeId = selfId(user);

  const boundConvert = convertLeadToClient.bind(null, id);
  const owner = { type: "LEAD" as const, leadId: id };

  // The record's own details — its own tab, so the section menu sits right under the header.
  const detailsContent = (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <div className="lg:col-span-2 space-y-6">
        <Card className="p-6">
          <PanelHeading icon={IdCard} tone="slate" title="Core information" />
          <LeadForm
            key={lead.updatedAt}
            lead={lead}
            workTypes={workTypes}
            leadSources={leadSources}
            teamMembers={allTeamMembers}
            partners={partners}
            submitLabel="Save changes"
            variant="compact"
          />
        </Card>
      </div>

      <div className="space-y-6">
        <Card className="p-6">
          <PanelHeading icon={ImageIcon} tone="slate" title="Company logo" />
          <CompanyLogoField
            kind="lead"
            id={id}
            name={lead.companyName}
            color={lead.color}
            logoUrl={lead.logoUrl}
          />
        </Card>
        <Card className="p-6">
          <PanelHeading icon={BarChart3} tone="slate" title="At a glance" />
          <dl className="space-y-3 text-sm">
            <div className="flex justify-between">
              <dt className="text-navy-500">Estimated value</dt>
              <dd className="text-navy-800 font-medium">
                {lead.estimatedValue ? formatCurrency(lead.estimatedValue) : "—"}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-navy-500">Source</dt>
              <dd className="text-navy-800 font-medium">
                {lead.sourceName || lead.sourceOther ? lead.sourceOther || lead.sourceName : "—"}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-navy-500">In pipeline since</dt>
              <dd className="text-navy-800 font-medium">{formatDate(lead.createdAt)}</dd>
            </div>
          </dl>
        </Card>

        <EmailSection
          contactEmail={lead.contactEmail}
          contactName={lead.contactName}
          companyName={lead.companyName}
        />
      </div>
    </div>
  );

  const leadSectionTabs: SectionTab[] = [
    {
      key: "details",
      label: "Lead info",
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
      count: lead.followUps.length + lead.tasks.length,
      content: (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <ScopedTaskList
            owner={owner}
            tasks={lead.tasks}
            today={today}
            assignOptions={assignOptions}
            currentAssigneeId={currentAssigneeId}
          />
          <FollowUpsList
            owner={{ leadId: id }}
            followUps={lead.followUps}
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
      count: lead.meetingNotes.length,
      content: (
        <MeetingNotesSection
          owner={owner}
          notes={lead.meetingNotes}
          today={today}
          senderFirstName={senderFirstName(user)}
          defaultTimezone={user.business.timezone}
        />
      ),
    },
    {
      key: "documents",
      label: "Documents",
      icon: <FileText size={15} />,
      color: "blue",
      count: lead.documents.length,
      content: <DocumentsSection owner={{ leadId: id }} documents={lead.documents} />,
    },
    {
      key: "discussion-notes",
      label: "Notes & Activity",
      icon: <StickyNote size={15} />,
      color: "slate",
      count: lead.notes.length,
      content: <NotesLog notes={lead.notes} kind="lead" entityId={id} mentionables={noteMentionOptions} />,
    },
    ...(isOwner
      ? [
          {
            key: "cost-profitability",
            label: "Cost & Profitability",
            icon: <DollarSign size={15} />,
            color: "teal" as const,
            count: costEntries.length,
            content: (
              <CostSummarySection
                entries={costEntries}
                clients={clients}
                leads={allLeads}
                teamMembers={teamMembers}
                workCategories={workCategories}
                totalInvoiced={0}
                budgetedHours={null}
                reportHref={`/api/reports?${new URLSearchParams({
                  leadId: id,
                  summary: "1",
                  ...(costFrom ? { dateFrom: costFrom } : {}),
                  ...(costTo ? { dateTo: costTo } : {}),
                }).toString()}`}
                logHref={`/tracker?logTime=1&leadId=${id}`}
                dateFrom={costFrom}
                dateTo={costTo}
              />
            ),
          },
        ]
      : []),
  ];

  return (
    <div>
      <BackLink href="/leads" label="Back to leads" />
      {converted && (
        <SuccessBanner>
          Status set to Won — a new client was created.{" "}
          <Link href={`/clients/${converted}`} className="underline underline-offset-2 font-medium">
            View client
          </Link>
        </SuccessBanner>
      )}
      <PageHeader
        media={
          <AvatarChip
            name={lead.companyName}
            color={lead.color}
            logoUrl={lead.logoUrl}
            className="h-14 w-14 rounded-[16px] text-base"
          />
        }
        eyebrow="Lead"
        title={lead.companyName}
        description={lead.contactName ?? undefined}
        meta={
          <div className="flex flex-wrap items-center gap-2">
            <EntityColorPicker color={lead.color} onSelect={setLeadColor.bind(null, id)} />
            <LeadStatusBadge status={lead.status} />
            {lead.archivedAt && <Badge tone="slate">Archived {formatDate(lead.archivedAt)}</Badge>}
            {(lead.workTypeName || lead.workTypeOther) && (
              <Badge tone="burnt">{lead.workTypeOther || lead.workTypeName}</Badge>
            )}
            {lead.estimatedValue && (
              <span className="text-sm text-navy-600">Est. {formatCurrency(lead.estimatedValue)}</span>
            )}
          </div>
        }
        action={
          <div className="flex flex-wrap items-center gap-2">
            {lead.status === "WON" && !lead.convertedClientId && (
              <form action={boundConvert}>
                <Button variant="primary" size="sm" type="submit">
                  Convert to client <ArrowRight size={15} />
                </Button>
              </form>
            )}
            {lead.convertedClientId && (
              <LinkButton href={`/clients/${lead.convertedClientId}`} variant="secondary" size="sm">
                View client <ArrowRight size={15} />
              </LinkButton>
            )}
            {!lead.convertedClientId && <ArchiveLeadButton leadId={id} archived={Boolean(lead.archivedAt)} />}
            <DeleteLeadButton leadId={id} companyName={lead.companyName} />
          </div>
        }
      />

      <RecordSectionTabs storageKey="record-detail" tabs={leadSectionTabs} />
    </div>
  );
}
