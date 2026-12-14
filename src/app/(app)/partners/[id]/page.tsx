import { notFound } from "next/navigation";
import { IdCard, CalendarClock, NotebookPen, FileText, DollarSign, Target, BarChart3, StickyNote } from "lucide-react";
import { Image as ImageIcon } from "lucide-react";
import { getPartner } from "@/lib/data/partners";
import { listTasks } from "@/lib/data/todos";
import { getBusinessToday } from "@/lib/data/businesses";
import { requireCurrentUser, senderFirstName } from "@/lib/currentUser";
import { deletePartner, setPartnerColor } from "@/app/(app)/partners/actions";
import { Card } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/PageHeader";
import { AvatarChip } from "@/components/ui/AvatarChip";
import { CompanyLogoField } from "@/components/ui/CompanyLogoField";
import { PanelHeading } from "@/components/ui/PanelHeading";
import { RecordSectionTabs, type SectionTab } from "@/components/ui/RecordSectionTabs";
import { BackLink } from "@/components/ui/BackLink";
import { EntityColorPicker } from "@/components/ui/EntityColorPicker";
import { PartnerForm } from "@/components/partners/PartnerForm";
import { PartnerStatusSelect } from "@/components/partners/PartnerStatusSelect";
import { ReferredLeadsList } from "@/components/partners/ReferredLeadsList";
import { CommissionsSection } from "@/components/partners/CommissionsSection";
import { EmailSection } from "@/components/EmailSection";
import { FollowUpsList } from "@/components/FollowUpsList";
import { MeetingNotesSection } from "@/components/MeetingNotesSection";
import { DocumentsSection } from "@/components/DocumentsSection";
import { ScopedTaskList } from "@/components/ScopedTaskList";
import { NotesLog } from "@/components/NotesLog";
import { Button } from "@/components/ui/Button";
import { formatDate, formatCurrency } from "@/lib/format";
import { buildAssignOptions, selfId } from "@/lib/assign";
import { mentionOptions } from "@/lib/mentions";
import { listTeamMembers } from "@/lib/data/teamMembers";

export default async function PartnerDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireCurrentUser();
  // Same "not found" treatment as a client a team member has no access to
  // (clients/[id]/page.tsx) rather than an ugly thrown-error page.
  if (user.role === "TEAM_MEMBER" && !user.teamMember.hasPartnersAccess) notFound();
  const [partner, today, teamMembers, tasks] = await Promise.all([
    getPartner(id, user.businessId),
    getBusinessToday(user.businessId),
    listTeamMembers(user.businessId),
    listTasks(user.businessId, { partnerId: id, includeExternal: true }),
  ]);
  if (!partner) notFound();

  const assignOptions = buildAssignOptions(user, teamMembers);
  const currentAssigneeId = selfId(user);
  const owner = { type: "PARTNER" as const, partnerId: id };
  const boundDeletePartner = deletePartner.bind(null, id);
  // Partners have no per-team-member access list to check against (like
  // leads, unlike clients) — every active, login-enabled team member is
  // eligible to be @mentioned.
  const noteMentionOptions = mentionOptions(
    user,
    teamMembers.filter((t) => t.hasLogin),
    null
  );

  // The record's own details — its own tab, so the section menu sits right under the header.
  const detailsContent = (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <div className="lg:col-span-2 space-y-6">
        <Card className="p-6">
          <PanelHeading icon={IdCard} tone="slate" title="Core information" />
          <PartnerForm key={partner.updatedAt} partner={partner} submitLabel="Save changes" variant="compact" />
        </Card>
      </div>

      <div className="space-y-6">
        <Card className="p-6">
          <PanelHeading icon={ImageIcon} tone="slate" title="Company logo" />
          <CompanyLogoField
            kind="partner"
            id={id}
            name={partner.companyName}
            color={partner.color}
            logoUrl={partner.logoUrl}
          />
        </Card>
        <Card className="p-6">
          <PanelHeading icon={BarChart3} tone="slate" title="At a glance" />
          <dl className="space-y-3 text-sm">
            <div className="flex justify-between">
              <dt className="text-navy-500">Revenue generated</dt>
              <dd className="font-heading text-base font-medium text-sage-700">
                {formatCurrency(partner.revenueGenerated)}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-navy-500">Referrals sent</dt>
              <dd className="text-navy-800 font-medium">{partner.referredLeads.length}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-navy-500">Partner since</dt>
              <dd className="text-navy-800 font-medium">{formatDate(partner.createdAt)}</dd>
            </div>
          </dl>
        </Card>

        <EmailSection
          contactEmail={partner.contactEmail}
          contactName={partner.contactName}
          companyName={partner.companyName}
        />
      </div>
    </div>
  );

  const partnerSectionTabs: SectionTab[] = [
    {
      key: "details",
      label: "Partner info",
      icon: <IdCard size={15} />,
      color: "navy",
      count: 0,
      content: detailsContent,
    },
    {
      key: "referrals",
      label: "Referrals",
      icon: <Target size={15} />,
      color: "sage",
      count: partner.referredLeads.length,
      content: <ReferredLeadsList leads={partner.referredLeads} />,
    },
    {
      key: "follow-ups",
      label: "Tasks & Follow-ups",
      icon: <CalendarClock size={15} />,
      color: "burnt",
      count: partner.followUps.length,
      content: (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <ScopedTaskList
            owner={owner}
            tasks={tasks}
            today={today}
            assignOptions={assignOptions}
            currentAssigneeId={currentAssigneeId}
          />
          <FollowUpsList
            owner={{ partnerId: id }}
            followUps={partner.followUps}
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
      count: partner.meetingNotes.length,
      content: (
        <MeetingNotesSection
          owner={owner}
          notes={partner.meetingNotes}
          today={today}
          senderFirstName={senderFirstName(user)}
          defaultTimezone={user.business.timezone}
        />
      ),
    },
    {
      key: "finance",
      label: "Finance",
      icon: <DollarSign size={15} />,
      color: "gold",
      count: partner.commissions.length,
      content: (
        <CommissionsSection
          partnerId={id}
          commissions={partner.commissions}
          referredLeads={partner.referredLeads}
          revenueGenerated={partner.revenueGenerated}
          today={today}
        />
      ),
    },
    {
      key: "documents",
      label: "Documents",
      icon: <FileText size={15} />,
      color: "blue",
      count: partner.documents.length,
      content: <DocumentsSection owner={{ partnerId: id }} documents={partner.documents} />,
    },
    {
      key: "discussion-notes",
      label: "Notes & Activity",
      icon: <StickyNote size={15} />,
      color: "slate",
      count: partner.notes.length,
      content: <NotesLog notes={partner.notes} kind="partner" entityId={id} mentionables={noteMentionOptions} />,
    },
  ];

  return (
    <div>
      <BackLink href="/partners" label="Back to partners" />
      <PageHeader
        media={
          <AvatarChip
            name={partner.companyName}
            color={partner.color}
            logoUrl={partner.logoUrl}
            className="h-14 w-14 rounded-[16px] text-base"
          />
        }
        eyebrow="Partner"
        title={partner.companyName}
        description={partner.contactName ?? undefined}
        meta={
          <div className="flex flex-wrap items-center gap-2">
            <EntityColorPicker color={partner.color} onSelect={setPartnerColor.bind(null, id)} />
            <PartnerStatusSelect partnerId={id} status={partner.status} />
          </div>
        }
        action={
          <form action={boundDeletePartner}>
            <Button variant="danger" size="sm" type="submit">
              Delete
            </Button>
          </form>
        }
      />

      <RecordSectionTabs storageKey="record-detail" tabs={partnerSectionTabs} />
    </div>
  );
}
