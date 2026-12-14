import { AvatarChip } from "@/components/ui/AvatarChip";
import { PartnerStatusBadge } from "@/components/ui/Badge";
import { EntityListRow, EntityNameCell } from "@/components/ui/EntityList";
import { formatCurrency } from "@/lib/format";
import type { PartnerSummary } from "@/lib/data/partners";

export const PARTNER_LIST_COLUMNS =
  "sm:grid-cols-[minmax(0,2.2fr)_minmax(0,0.8fr)_minmax(0,1fr)_minmax(0,1fr)_16px]";

/** One partner on the Partners list: referrals and revenue, plus what's owed only when something is. Status shows only when it isn't Active. */
export function PartnerListRow({ partner }: { partner: PartnerSummary }) {
  return (
    <EntityListRow href={`/partners/${partner.id}`} columns={PARTNER_LIST_COLUMNS}>
      <EntityNameCell
        chip={<AvatarChip name={partner.companyName} color={partner.color} logoUrl={partner.logoUrl} className="h-9 w-9" />}
        name={partner.companyName}
        contact={partner.contactName}
        after={partner.status !== "ACTIVE" ? <PartnerStatusBadge status={partner.status} /> : undefined}
      />
      <p className="pl-12 text-xs text-navy-600 sm:pl-0 sm:text-right sm:text-sm">
        {partner.referralCount} <span className="sm:hidden">{partner.referralCount === 1 ? "referral" : "referrals"}</span>
      </p>
      <p className="text-xs font-semibold tabular-nums text-sage-600 sm:text-right sm:text-sm">
        {formatCurrency(partner.revenueGenerated)}
        <span className="font-normal text-navy-400 sm:hidden"> revenue</span>
      </p>
      <div className="sm:text-right">
        {partner.amountOwed > 0 && (
          <span className="inline-flex rounded-full bg-gold-100 px-2.5 py-0.5 text-xs font-semibold text-gold-600 tabular-nums">
            {formatCurrency(partner.amountOwed)} owed
          </span>
        )}
      </div>
    </EntityListRow>
  );
}
