import { CalendarClock } from "lucide-react";
import { AvatarChip } from "@/components/ui/AvatarChip";
import { LeadStatusBadge } from "@/components/ui/Badge";
import { EntityListRow, EntityNameCell } from "@/components/ui/EntityList";
import { HotToggle } from "@/components/ui/HotToggle";
import { formatCurrency, formatDate, isOverdue } from "@/lib/format";
import { cn } from "@/lib/cn";
import { setLeadHot } from "@/app/(app)/leads/actions";
import type { Lead } from "@/lib/types";

export const LEAD_LIST_COLUMNS =
  "sm:grid-cols-[minmax(0,2.2fr)_minmax(0,1.1fr)_minmax(0,1fr)_minmax(0,0.6fr)_minmax(0,0.9fr)_16px]";

/**
 * One lead on the Leads list. Only what's set is shown: the next follow-up
 * (red when overdue), the owner's initials, the estimate. The hot flame
 * shows when the lead is hot, and appears on hover to mark one.
 */
export function LeadListRow({
  lead,
  today,
}: {
  lead: Lead & { nextFollowUpDate: string | null };
  today: string;
}) {
  const overdue = isOverdue(lead.nextFollowUpDate, today) && lead.status !== "WON" && lead.status !== "LOST";

  return (
    <EntityListRow href={`/leads/${lead.id}`} columns={LEAD_LIST_COLUMNS}>
      <EntityNameCell
        chip={<AvatarChip name={lead.companyName} color={lead.color} logoUrl={lead.logoUrl} className="h-9 w-9" />}
        name={lead.companyName}
        contact={lead.contactName}
        after={
          <HotToggle
            hot={lead.hot}
            onToggle={setLeadHot.bind(null, lead.id)}
            size={14}
            className={cn("-my-1", !lead.hot && "sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100")}
          />
        }
      />
      <div className="pl-12 sm:pl-0">
        <LeadStatusBadge status={lead.status} />
      </div>
      <div className="text-xs sm:text-sm">
        {lead.nextFollowUpDate && (
          <span className={cn("inline-flex items-center gap-1", overdue ? "font-semibold text-brick-600" : "text-navy-600")}>
            <CalendarClock size={13} />
            {overdue ? "Overdue · " : ""}
            {formatDate(lead.nextFollowUpDate)}
          </span>
        )}
      </div>
      <div>
        {lead.leadOwnerName && (
          <span title={`Owner: ${lead.leadOwnerName}`} className="inline-flex">
            <AvatarChip
              name={lead.leadOwnerName}
              color={lead.leadOwnerColor}
              className="h-6 w-6 rounded-full text-[10px]"
            />
          </span>
        )}
      </div>
      <p className="text-sm font-semibold tabular-nums text-navy-900 sm:text-right">
        {lead.estimatedValue ? formatCurrency(lead.estimatedValue) : ""}
      </p>
    </EntityListRow>
  );
}
