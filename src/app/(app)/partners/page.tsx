import { redirect } from "next/navigation";
import { PageHeader } from "@/components/ui/PageHeader";
import { LinkButton } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { PartnerFilterBar } from "@/components/partners/PartnerFilterBar";
import { PARTNER_LIST_COLUMNS, PartnerListRow } from "@/components/partners/PartnerListRow";
import { EntityList } from "@/components/ui/EntityList";
import { listPartners } from "@/lib/data/partners";
import { requireCurrentUser } from "@/lib/currentUser";
import { Plus, Handshake } from "lucide-react";

export default async function PartnersPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; q?: string }>;
}) {
  const { status, q } = await searchParams;

  const user = await requireCurrentUser();
  const isOwner = user.role === "OWNER";
  // Team members without Partners access are bounced to / (same landing spot
  // proxy.ts used to redirect them to before this became a granular,
  // per-team-member permission — see requirePartnerAccess in currentUser.ts).
  if (!isOwner && !user.teamMember.hasPartnersAccess) redirect("/");
  const partners = await listPartners(user.businessId, { includeInactive: status === "all", search: q });

  return (
    <div>
      <PageHeader
        icon={Handshake}
        tone="slate"
        eyebrow="Partners"
        title="Referral partners"
        description="Strategic partners you work with and the referrals they send"
        action={
          isOwner ? (
            <LinkButton href="/partners/new">
              <Plus size={16} /> New partner
            </LinkButton>
          ) : undefined
        }
      />
      <PartnerFilterBar status={status} q={q} />
      {partners.length === 0 ? (
        <EmptyState
          title={q ? `No partners match “${q}”` : status === "all" ? "No partners yet" : "No active partners"}
          description="Add a strategic partner to start tracking meetings, referrals, and commissions."
          action={isOwner ? <LinkButton href="/partners/new">Add a partner</LinkButton> : undefined}
        />
      ) : (
        <EntityList
          columns={PARTNER_LIST_COLUMNS}
          labels={[{ text: "Partner" }, { text: "Referrals", right: true }, { text: "Revenue", right: true }, { text: "Owed", right: true }]}
          count={partners.length}
          noun={["partner", "partners"]}
        >
          {partners.map((partner) => (
            <PartnerListRow key={partner.id} partner={partner} />
          ))}
        </EntityList>
      )}
    </div>
  );
}
