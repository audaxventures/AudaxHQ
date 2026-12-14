import Link from "next/link";
import { CalendarClock } from "lucide-react";
import { AvatarChip } from "@/components/ui/AvatarChip";
import { Card } from "@/components/ui/Card";
import { WorkItemStatusSelect } from "@/components/billing/WorkItemRow";
import { formatCurrency } from "@/lib/format";
import type { Retainers, WorkItem } from "@/lib/data/billing";

function monthLabel(today: string) {
  return new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(`${today}T00:00:00Z`)
  );
}

function RetainerRow({ item, showMonth }: { item: WorkItem; showMonth?: boolean }) {
  return (
    <li className="flex items-center gap-3 py-2">
      <Link href={`/clients/${item.clientId}`} className="flex min-w-0 flex-1 items-center gap-3 group/client">
        <AvatarChip name={item.clientName} color={item.clientColor} logoUrl={item.clientLogoUrl} className="h-7 w-7 rounded-[8px] text-[10px]" />
        <span className="min-w-0 truncate text-sm font-medium text-navy-900 group-hover/client:text-burnt-600">
          {item.clientName}
          {showMonth && <span className="font-normal text-navy-500"> · {item.label}</span>}
        </span>
      </Link>
      <span className="shrink-0 text-sm font-semibold tabular-nums text-navy-900">{formatCurrency(item.amount)}</span>
      <WorkItemStatusSelect clientId={item.clientId} item={item} />
    </li>
  );
}

/**
 * A small checklist of monthly retainers, kept apart from work in progress:
 * has this month's retainer been invoiced, and has it been paid? Earlier
 * months that still aren't paid stay listed until they are.
 */
export function RetainersPanel({ retainers, today }: { retainers: Retainers; today: string }) {
  const { current, earlierUnpaid } = retainers;
  if (current.length === 0 && earlierUnpaid.length === 0) return null;

  const invoiced = current.filter((r) => r.status === "INVOICED" || r.status === "PAID").length;
  const paid = current.filter((r) => r.status === "PAID").length;

  return (
    <Card className="mb-6 p-4 sm:p-5">
      <div className="mb-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <div className="flex items-center gap-2.5">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] bg-gold-100 text-gold-600">
            <CalendarClock size={14} />
          </div>
          <h2 className="font-heading text-base font-medium text-navy-900">Monthly retainers · {monthLabel(today)}</h2>
        </div>
        {current.length > 0 && (
          <p className="text-xs text-navy-500">
            <span className="font-semibold text-navy-800">
              {invoiced} of {current.length}
            </span>{" "}
            invoiced · <span className="font-semibold text-navy-800">{paid}</span> paid
          </p>
        )}
      </div>

      {current.length > 0 && (
        <ul className="divide-y divide-navy-100">
          {current.map((item) => (
            <RetainerRow key={item.id} item={item} />
          ))}
        </ul>
      )}

      {earlierUnpaid.length > 0 && (
        <div className="mt-3 border-t border-navy-100 pt-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-navy-500">Earlier months not yet paid</p>
          <ul className="divide-y divide-navy-100">
            {earlierUnpaid.map((item) => (
              <RetainerRow key={item.id} item={item} showMonth />
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}
