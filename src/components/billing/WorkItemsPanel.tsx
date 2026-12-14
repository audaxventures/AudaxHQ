"use client";

import { useState } from "react";
import { FileText, Plus } from "lucide-react";
import { SectionPanel } from "@/components/ui/SectionPanel";
import { formatCurrency } from "@/lib/format";
import { cn } from "@/lib/cn";
import { acceptedValue, quoteValue, type Invoice } from "@/lib/types";
import type { WorkItemTimeEntry } from "@/lib/data/billing";
import { WorkItemForm } from "@/components/billing/WorkItemForm";
import { WorkItemRow } from "@/components/billing/WorkItemRow";

type Filter = "open" | "accepted" | "quotes" | "billed" | "all";

const FILTERS: { key: Filter; label: string }[] = [
  { key: "open", label: "To bill" },
  { key: "accepted", label: "Accepted" },
  { key: "quotes", label: "Quotes" },
  { key: "billed", label: "Invoiced" },
  { key: "all", label: "All" },
];

function SummaryTile({ label, amount, count, accent }: { label: string; amount: number; count: number; accent?: boolean }) {
  return (
    <div
      className={cn(
        "rounded-xl border px-4 py-3",
        accent && count > 0 ? "border-burnt-300 bg-burnt-100/60" : "border-navy-100 bg-cream-100/40"
      )}
    >
      <p className="text-xs font-medium uppercase tracking-wide text-navy-500">{label}</p>
      <p className="mt-0.5 font-heading text-xl text-navy-900 tabular-nums">{formatCurrency(amount)}</p>
      <p className="text-xs text-navy-400">
        {count} {count === 1 ? "item" : "items"}
      </p>
    </div>
  );
}

/**
 * A client's billable work, on the client page's Billing tab: what's been
 * quoted, what's been accepted but not started yet, what's in progress, what's ready to be invoiced (the reminder), and
 * what's already been invoiced. Not an invoicing tool — invoices themselves are created in
 * the accounting software; this tracks what still needs to be billed.
 */
export function WorkItemsPanel({
  clientId,
  items,
  defaultHourlyRate,
  description,
  timeEntries,
  today,
  nudgeDays,
  quoteFollowUpDays,
}: {
  clientId: string;
  items: Invoice[];
  defaultHourlyRate: string | null;
  description?: string;
  /** Time logged against this client's work items. */
  timeEntries: WorkItemTimeEntry[];
  today: string;
  /** Ready-to-invoice reminder threshold, in days (Settings → Invoicing). */
  nudgeDays: number;
  /** Quote follow-up threshold, in days (Settings → Invoicing). */
  quoteFollowUpDays: number;
}) {
  const [filter, setFilter] = useState<Filter>("open");
  const [adding, setAdding] = useState<null | "work" | "quote">(null);

  const ready = items.filter((i) => i.status === "READY_TO_INVOICE");
  // A monthly retainer not yet invoiced isn't work in progress — it's listed
  // with the open items (marked Not invoiced) but kept out of this total.
  const inProgress = items.filter((i) => i.status === "NOT_INVOICED" && i.periodMonth === null);
  const retainersToInvoice = items.filter((i) => i.status === "NOT_INVOICED" && i.periodMonth !== null);
  const billed = items.filter((i) => i.status === "INVOICED" || i.status === "PAID");
  const openQuotes = items.filter((i) => i.status === "QUOTE_SENT" || i.status === "QUOTE_DRAFT");
  const pastQuotes = items.filter((i) => i.status === "QUOTE_DECLINED" || i.status === "QUOTE_EXPIRED");
  // Agreed but not started (the client may want to wait) — queued, not yet work to bill.
  const accepted = items.filter((i) => i.status === "ACCEPTED");
  const sum = (list: Invoice[]) => list.reduce((s, i) => s + Number(i.amount), 0);

  // Ready-to-invoice first (the reminder), then in-progress work. Quotes:
  // sent before drafts, then declined / expired as the record of what was offered.
  const visible =
    filter === "open"
      ? [...ready, ...retainersToInvoice, ...inProgress]
      : filter === "accepted"
        ? accepted
      : filter === "quotes"
        ? [
            ...openQuotes.filter((i) => i.status === "QUOTE_SENT"),
            ...openQuotes.filter((i) => i.status === "QUOTE_DRAFT"),
            ...pastQuotes,
          ]
        : filter === "billed"
          ? billed
          : items;

  return (
    <SectionPanel
      eyebrow="Billing"
      title="Work to bill"
      description={description}
      tone="gold"
      action={
        !adding && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setAdding("quote");
                setFilter("quotes");
              }}
              className="flex items-center gap-1.5 rounded-lg border border-navy-200 bg-white px-3 py-1.5 text-sm font-medium text-navy-700 hover:border-navy-400 cursor-pointer"
            >
              <FileText size={15} /> New quote
            </button>
            <button
              type="button"
              onClick={() => setAdding("work")}
              className="flex items-center gap-1.5 rounded-lg bg-navy-900 px-3 py-1.5 text-sm font-medium text-cream-50 hover:bg-navy-800 cursor-pointer"
            >
              <Plus size={15} /> Add work item
            </button>
          </div>
        )
      }
    >
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <SummaryTile label="Ready to invoice" amount={sum(ready)} count={ready.length} accent />
        <SummaryTile label="In progress" amount={sum(inProgress)} count={inProgress.length} />
        <SummaryTile
          label="Accepted, not started"
          amount={accepted.reduce((s, i) => s + acceptedValue(i), 0)}
          count={accepted.length}
        />
        <SummaryTile
          label="Open quotes"
          amount={openQuotes.reduce((s, i) => s + quoteValue(i), 0)}
          count={openQuotes.length}
        />
        <SummaryTile label="Invoiced" amount={sum(billed)} count={billed.length} />
      </div>

      {adding && (
        <div className="mb-4 rounded-xl border border-dashed border-navy-200 p-4">
          <WorkItemForm
            clientId={clientId}
            defaultHourlyRate={defaultHourlyRate}
            quote={adding === "quote"}
            onDone={() => setAdding(null)}
          />
        </div>
      )}

      <div className="mb-3 flex gap-1.5">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            type="button"
            onClick={() => setFilter(f.key)}
            className={cn(
              "rounded-full px-3 py-1 text-xs font-medium transition-colors cursor-pointer",
              filter === f.key ? "bg-navy-900 text-cream-50" : "bg-navy-100/60 text-navy-600 hover:bg-navy-100"
            )}
          >
            {f.label}
          </button>
        ))}
      </div>

      <div className="space-y-2">
        {visible.length === 0 ? (
          <p className="py-4 text-sm text-navy-400">
            {filter === "open"
              ? "Nothing waiting to be billed. Add a work item when you start something billable."
              : filter === "accepted"
                ? "Nothing accepted and waiting to start. When a client accepts a quote, it waits here until you use Start work."
              : filter === "quotes"
                ? "No quotes yet. Use New quote to keep track of work you've proposed to this client."
                : filter === "billed"
                ? "Nothing invoiced yet."
                : "No work items yet."}
          </p>
        ) : (
          visible.map((item) => (
            <WorkItemRow
              key={item.id}
              clientId={clientId}
              item={item}
              defaultHourlyRate={defaultHourlyRate}
              timeEntries={timeEntries.filter((e) => e.workItemId === item.id)}
              today={today}
              nudgeDays={nudgeDays}
              quoteFollowUpDays={quoteFollowUpDays}
            />
          ))
        )}
      </div>
    </SectionPanel>
  );
}
