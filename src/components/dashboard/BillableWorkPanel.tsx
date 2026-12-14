"use client";

import { useState } from "react";
import Link from "next/link";
import { AlertTriangle, ArrowRight, Briefcase } from "lucide-react";
import { AvatarChip } from "@/components/ui/AvatarChip";
import { Card } from "@/components/ui/Card";
import { WorkItemStatusSelect } from "@/components/billing/WorkItemRow";
import { formatCurrency } from "@/lib/format";
import { cn } from "@/lib/cn";
import { READY_TO_INVOICE_NUDGE_DAYS, daysSince } from "@/lib/types";
import type { WorkItem } from "@/lib/data/billing";

const MAX_VISIBLE = 5;

type View = "progress" | "ready";

interface RowInfo {
  item: WorkItem;
  hours: number;
  estimate: number | null;
  /** Only for an accepted quote billing more than was quoted. */
  overQuoteBy: number | null;
  readyDays: number | null;
  warning: string | null;
}

function rowInfo(item: WorkItem, today: string, nudgeDays: number): RowInfo {
  const hours = Number(item.hours ?? 0);
  const estimate = item.estimatedHours !== null && Number(item.estimatedHours) > 0 ? Number(item.estimatedHours) : null;
  const overEstimate = estimate !== null && hours > estimate;
  const overQuoteBy =
    item.quotedAmount !== null && Number(item.amount) > Number(item.quotedAmount)
      ? Number(item.amount) - Number(item.quotedAmount)
      : null;
  const readyDays =
    item.status === "READY_TO_INVOICE" ? daysSince(item.statusChangedAt ?? item.createdAt, today) : null;

  let warning: string | null = null;
  if (readyDays !== null && readyDays >= nudgeDays) warning = `Ready ${readyDays} days — invoice it`;
  else if (overQuoteBy !== null) warning = `${formatCurrency(overQuoteBy)} over quote`;
  else if (overEstimate) warning = "Over estimate";

  return { item, hours, estimate, overQuoteBy, readyDays, warning };
}

function TabPill({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "rounded-full border px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer",
        active
          ? "border-navy-900 bg-navy-900 text-cream-50"
          : "border-navy-200 bg-transparent text-navy-600 hover:border-navy-400"
      )}
    >
      {children}
    </button>
  );
}

/**
 * The owner's dashboard snapshot of billable work: what's In progress and
 * what's Ready to invoice, from the Billing feature. Only billing work items
 * appear here — client to-dos keep their own card. Items needing attention
 * (ready too long, over quote, over estimate) come first, then the
 * longest-running.
 */
export function BillableWorkPanel({
  items,
  today,
  nudgeDays = READY_TO_INVOICE_NUDGE_DAYS,
}: {
  /** NOT_INVOICED and READY_TO_INVOICE work items, longest in their status first — see listWorkItems. */
  items: WorkItem[];
  today: string;
  nudgeDays?: number;
}) {
  const rows = items.map((item) => rowInfo(item, today, nudgeDays));
  const inProgress = rows.filter((r) => r.item.status === "NOT_INVOICED");
  const ready = rows.filter((r) => r.item.status === "READY_TO_INVOICE");
  const inProgressTotal = inProgress.reduce((sum, r) => sum + Number(r.item.amount), 0);
  const readyTotal = ready.reduce((sum, r) => sum + Number(r.item.amount), 0);

  const [view, setView] = useState<View>(inProgress.length === 0 && ready.length > 0 ? "ready" : "progress");
  const viewRows = view === "progress" ? inProgress : ready;
  // Stable sort: flagged rows first, otherwise keep the longest-running order from the query.
  const sorted = [...viewRows].sort((a, b) => Number(b.warning !== null) - Number(a.warning !== null));
  const visible = sorted.slice(0, MAX_VISIBLE);
  const hiddenCount = sorted.length - visible.length;
  const billingHref = view === "progress" ? "/billing?view=progress" : "/billing";

  return (
    <Card tone="blue" className="flex h-full flex-col p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] bg-blue-100 text-blue-600">
            <Briefcase size={14} />
          </div>
          <h3 className="font-heading text-base font-medium text-navy-900">Billable Work in Progress</h3>
        </div>
        <div className="flex shrink-0 gap-1.5">
          <TabPill active={view === "progress"} onClick={() => setView("progress")}>
            In progress ({inProgress.length})
          </TabPill>
          <TabPill active={view === "ready"} onClick={() => setView("ready")}>
            Ready to invoice ({ready.length})
          </TabPill>
        </div>
      </div>

      <div className="min-h-0 flex-1">
        {visible.length === 0 ? (
          <p className="px-1 py-2.5 text-sm text-navy-400">
            {view === "progress" ? "No billable work in progress." : "Nothing waiting to be invoiced."}
          </p>
        ) : (
          <ul className="divide-y divide-navy-100 -mx-1">
            {visible.map(({ item, warning }) => (
              // One line per item: who, what, status. Amounts and hours live on
              // the Billing page; a flagged item keeps a warning icon, with the
              // reason on hover.
              <li key={item.id} className="flex items-center gap-3 px-1 py-2">
                <Link href={`/clients/${item.clientId}`} className="shrink-0" aria-label={item.clientName}>
                  <AvatarChip name={item.clientName} color={item.clientColor} logoUrl={item.clientLogoUrl} />
                </Link>
                <Link
                  href={`/clients/${item.clientId}`}
                  className="min-w-0 flex-1 truncate text-sm font-medium text-navy-900 hover:underline"
                >
                  {item.label}
                  <span className="font-normal text-navy-500"> · {item.clientName}</span>
                </Link>
                {warning && (
                  <span title={warning} aria-label={warning} className="shrink-0 text-brick-600">
                    <AlertTriangle size={14} />
                  </span>
                )}
                <span className="shrink-0">
                  <WorkItemStatusSelect clientId={item.clientId} item={item} />
                </span>
              </li>
            ))}
          </ul>
        )}
        {hiddenCount > 0 && (
          <Link href={billingHref} className="mt-1 block px-1 text-xs font-medium text-navy-400 hover:underline">
            +{hiddenCount} more
          </Link>
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-1 text-xs">
        <span className="text-navy-500">
          <span className="font-semibold tabular-nums text-navy-800">{formatCurrency(inProgressTotal)}</span> in
          progress ·{" "}
          <span className="font-semibold tabular-nums text-burnt-700">{formatCurrency(readyTotal)}</span> ready to
          invoice
        </span>
        <Link href={billingHref} className="inline-flex items-center gap-1 font-medium text-burnt-600 hover:underline">
          View billing <ArrowRight size={12} />
        </Link>
      </div>
    </Card>
  );
}
