"use client";

import { useState, useTransition } from "react";
import { Check, Clock, ChevronRight, Pencil, Trash2, X } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { formatCurrency, formatDate, formatDateInput } from "@/lib/format";
import { Input, Label } from "@/components/ui/Field";
import { cn } from "@/lib/cn";
import {
  INVOICE_STATUS_LABELS,
  INVOICE_STATUS_ORDER,
  QUOTE_FOLLOW_UP_DAYS,
  QUOTE_STATUS_ORDER,
  READY_TO_INVOICE_NUDGE_DAYS,
  daysSince,
  isQuoteStatus,
  quoteValue,
  type Invoice,
  type InvoiceStatus,
} from "@/lib/types";
import type { WorkItemTimeEntry } from "@/lib/data/billing";
import { deleteInvoice, deleteWorkItemTimeEntry, logTimeOnWorkItem, setWorkItemStatus } from "@/app/(app)/clients/actions";
import { WorkItemForm } from "@/components/billing/WorkItemForm";

const STATUS_PILL_CLASSES: Record<InvoiceStatus, string> = {
  QUOTE_DRAFT: "border-dashed border-navy-300 bg-white text-navy-500",
  QUOTE_SENT: "border-violet-100 bg-violet-100 text-violet-600",
  QUOTE_DECLINED: "border-brick-100 bg-brick-100 text-brick-600",
  QUOTE_EXPIRED: "border-slate-100 bg-slate-100 text-slate-600",
  NOT_INVOICED: "border-navy-200 bg-white text-navy-700",
  READY_TO_INVOICE: "border-burnt-300 bg-burnt-100 text-burnt-700",
  INVOICED: "border-sage-100 bg-sage-100 text-sage-600",
  PAID: "border-sage-100 bg-sage-100 text-sage-600",
};

/**
 * The one-click status control — a native select styled as a status pill, so
 * changing status never needs the edit form. A quote offers the quote
 * statuses plus "Accepted", which moves it into billable work (In progress);
 * a work item offers the work statuses.
 */
export function WorkItemStatusSelect({ clientId, item }: { clientId: string; item: Invoice }) {
  const [pending, startTransition] = useTransition();
  const [optimistic, setOptimistic] = useState<InvoiceStatus>(item.status);
  const status = pending ? optimistic : item.status;
  return (
    <select
      aria-label={`Status for ${item.label}`}
      value={status}
      disabled={pending}
      onChange={(e) => {
        const next = e.target.value as InvoiceStatus;
        setOptimistic(next);
        startTransition(async () => {
          await setWorkItemStatus(clientId, item.id, next);
        });
      }}
      className={cn(
        "cursor-pointer appearance-none rounded-full border px-4 py-1 text-center [text-align-last:center] text-xs leading-5 font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-burnt-100 disabled:opacity-60",
        "bg-[url('data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 20 20%22 fill=%22%2355637a%22><path fill-rule=%22evenodd%22 d=%22M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.24 4.5a.75.75 0 01-1.08 0l-4.24-4.5a.75.75 0 01.02-1.06z%22 clip-rule=%22evenodd%22/></svg>')] bg-no-repeat bg-[right_0.45rem_center] bg-[length:0.85rem]",
        STATUS_PILL_CLASSES[status]
      )}
    >
      {isQuoteStatus(item.status) ? (
        <>
          {QUOTE_STATUS_ORDER.map((s) => (
            <option key={s} value={s}>
              {INVOICE_STATUS_LABELS[s]}
            </option>
          ))}
          <option value="NOT_INVOICED">Accepted</option>
        </>
      ) : item.periodMonth !== null ? (
        // A monthly retainer is never "work in progress" — it's just whether this month's invoice has gone out and been paid.
        <>
          <option value="NOT_INVOICED">Not invoiced</option>
          {item.status === "READY_TO_INVOICE" && <option value="READY_TO_INVOICE">Ready to invoice</option>}
          <option value="INVOICED">Invoiced</option>
          <option value="PAID">Paid</option>
        </>
      ) : (
        INVOICE_STATUS_ORDER.map((s) => (
          <option key={s} value={s}>
            {INVOICE_STATUS_LABELS[s]}
          </option>
        ))
      )}
    </select>
  );
}

function hoursSummary(item: Invoice): { text: string; over: boolean } | null {
  const est = item.estimatedHours !== null ? Number(item.estimatedHours) : null;
  if (isQuoteStatus(item.status)) {
    // A quote has no billable hours yet — show what's being proposed.
    if (item.invoiceType === "HOURLY") return { text: `${est ?? 0}h × ${formatCurrency(item.hourlyRate ?? 0)}/hr`, over: false };
    return est === null ? null : { text: `est. ${est}h`, over: false };
  }
  if (item.invoiceType === "HOURLY") {
    const hours = item.hours !== null ? Number(item.hours) : 0;
    const rate = formatCurrency(item.hourlyRate ?? 0);
    const base = `${hours}h × ${rate}/hr`;
    if (est === null) return { text: base, over: false };
    return { text: `${base} · est. ${est}h`, over: hours > est };
  }
  return est === null ? null : { text: `est. ${est}h`, over: false };
}

function LogTimeForm({ clientId, item, today, onDone }: { clientId: string; item: Invoice; today: string; onDone: () => void }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const idp = `log-${item.id}`;
  return (
    <form
      action={(formData) => {
        setError(null);
        startTransition(async () => {
          try {
            await logTimeOnWorkItem(clientId, item.id, formData);
            onDone();
          } catch (e) {
            setError(e instanceof Error ? e.message : "Couldn't log that time.");
          }
        });
      }}
      className="mt-3 rounded-lg border border-dashed border-navy-200 bg-cream-100/40 p-3"
    >
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-[auto_6rem_1fr]">
        <div>
          <Label htmlFor={`${idp}-date`}>Date</Label>
          <Input id={`${idp}-date`} name="date" type="date" defaultValue={today} required />
        </div>
        <div>
          <Label htmlFor={`${idp}-hours`}>Hours</Label>
          <Input id={`${idp}-hours`} name="hours" type="number" step="0.25" min="0.25" max="24" placeholder="0" required autoFocus />
        </div>
        <div className="col-span-2 sm:col-span-1">
          <Label htmlFor={`${idp}-note`}>Note (optional)</Label>
          <Input id={`${idp}-note`} name="description" placeholder="What you worked on" />
        </div>
      </div>
      {item.timeEntryCount === 0 && Number(item.hours) > 0 && (
        <p className="mt-2 text-xs text-navy-500">
          The {Number(item.hours)}h already on this item will be kept as an opening entry — from now on, billable hours come from the time log.
        </p>
      )}
      {error && <p className="mt-2 text-sm text-brick-600">{error}</p>}
      <div className="mt-3 flex gap-2">
        <button
          type="submit"
          disabled={pending}
          className="rounded-lg bg-navy-900 px-3 py-1.5 text-sm font-medium text-cream-50 hover:bg-navy-800 cursor-pointer disabled:opacity-50"
        >
          Log time
        </button>
        <button
          type="button"
          onClick={onDone}
          className="rounded-lg border border-navy-200 px-3 py-1.5 text-sm font-medium text-navy-600 hover:bg-navy-100 cursor-pointer"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}

function TimeLogList({ clientId, entries, canEdit }: { clientId: string; entries: WorkItemTimeEntry[]; canEdit: boolean }) {
  const [, startTransition] = useTransition();
  return (
    <ul className="mt-3 divide-y divide-navy-100 rounded-lg border border-navy-100 text-xs">
      {entries.map((e) => (
        <li key={e.id} className="flex items-center gap-3 px-3 py-2">
          <span className="w-24 shrink-0 text-navy-500">{formatDate(e.date)}</span>
          <span className="w-12 shrink-0 font-semibold text-navy-900 tabular-nums">{e.hours}h</span>
          <span className="min-w-0 flex-1 truncate text-navy-500">
            {e.description || <span className="text-navy-300">No note</span>}
            {e.teamMemberName && <span className="text-navy-400"> · {e.teamMemberName}</span>}
          </span>
          {canEdit && (
            <button
              type="button"
              onClick={() => {
                if (!window.confirm(`Remove ${e.hours}h on ${formatDate(e.date)} from this work item's time log?`)) return;
                startTransition(async () => deleteWorkItemTimeEntry(clientId, e.id));
              }}
              className="p-1 text-navy-300 hover:text-brick-600 cursor-pointer"
              aria-label={`Remove time entry from ${formatDate(e.date)}`}
            >
              <X size={13} />
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

export function WorkItemRow({
  clientId,
  item,
  defaultHourlyRate,
  timeEntries = [],
  today,
  nudgeDays = READY_TO_INVOICE_NUDGE_DAYS,
  quoteFollowUpDays = QUOTE_FOLLOW_UP_DAYS,
}: {
  clientId: string;
  item: Invoice;
  defaultHourlyRate?: string | number | null;
  /** This item's time log (only hourly items have one). */
  timeEntries?: WorkItemTimeEntry[];
  /** YYYY-MM-DD in the business's timezone — for "ready for N days" and the log-time date default. */
  today: string;
  /** The workspace's Ready-to-invoice reminder threshold (Settings → Invoicing). */
  nudgeDays?: number;
  /** The workspace's quote follow-up threshold (Settings → Invoicing). */
  quoteFollowUpDays?: number;
}) {
  const [editing, setEditing] = useState(false);
  const [accepting, startAccept] = useTransition();
  const [logging, setLogging] = useState(false);
  const [showLog, setShowLog] = useState(false);
  const [, startTransition] = useTransition();

  if (editing) {
    return (
      <div className="rounded-xl border border-navy-200 bg-cream-100/40 p-4">
        <WorkItemForm
          item={item}
          clientId={clientId}
          defaultHourlyRate={defaultHourlyRate}
          onDone={() => setEditing(false)}
        />
      </div>
    );
  }

  const summary = hoursSummary(item);
  const isBilled = item.status === "INVOICED" || item.status === "PAID";
  const isQuote = isQuoteStatus(item.status);
  const isOpenQuote = item.status === "QUOTE_DRAFT" || item.status === "QUOTE_SENT";
  const canLogTime = item.invoiceType === "HOURLY" && !isBilled && !isQuote;
  const daysSent =
    item.status === "QUOTE_SENT" ? daysSince(item.quoteSentDate ?? item.statusChangedAt ?? item.createdAt, today) : null;
  const pastValidUntil =
    item.status === "QUOTE_SENT" && item.quoteValidUntil !== null && formatDateInput(item.quoteValidUntil) < today;
  const needsFollowUp = (daysSent !== null && daysSent >= quoteFollowUpDays) || pastValidUntil;
  // Accepted quotes keep what was quoted, so billed work can be compared to it.
  const overQuote = !isQuote && item.quotedAmount !== null && Number(item.amount) > Number(item.quotedAmount);
  const estimatedAmount =
    !isQuote && item.invoiceType === "HOURLY" && !Number(item.hours) && item.estimatedHours && Number(item.hourlyRate)
      ? Number(item.estimatedHours) * Number(item.hourlyRate)
      : null;
  const daysReady = item.status === "READY_TO_INVOICE" ? daysSince(item.statusChangedAt ?? item.createdAt, today) : null;
  const readyTooLong = daysReady !== null && daysReady >= nudgeDays;

  return (
    <div
      className={cn(
        "group rounded-xl border bg-white px-4 py-3",
        readyTooLong || needsFollowUp ? "border-burnt-300" : "border-navy-100",
        (item.status === "QUOTE_DECLINED" || item.status === "QUOTE_EXPIRED") && "opacity-75"
      )}
    >
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm font-medium text-navy-900">{item.label}</p>
            <Badge tone={item.periodMonth !== null ? "gold" : item.invoiceType === "HOURLY" ? "slate" : "navy"}>
              {/* Auto-created monthly entries for recurring clients read as a retainer, not a project. */}
              {item.periodMonth !== null ? "Retainer" : item.invoiceType === "HOURLY" ? "Hourly" : "Project"}
            </Badge>
            {daysReady !== null && (
              <span className={cn("text-xs", readyTooLong ? "font-semibold text-burnt-600" : "text-navy-400")}>
                {daysReady === 0 ? "Ready today" : `Ready for ${daysReady} ${daysReady === 1 ? "day" : "days"}`}
                {readyTooLong && " — time to invoice"}
              </span>
            )}
            {item.status === "QUOTE_DRAFT" && <span className="text-xs text-navy-400">Not sent yet</span>}
            {daysSent !== null && (
              <span className={cn("text-xs", needsFollowUp ? "font-semibold text-burnt-600" : "text-navy-400")}>
                {daysSent === 0 ? "Sent today" : `Sent ${daysSent} ${daysSent === 1 ? "day" : "days"} ago`}
                {needsFollowUp && " — follow up"}
              </span>
            )}
            {(item.status === "QUOTE_DECLINED" || item.status === "QUOTE_EXPIRED") && item.quoteDecidedDate && (
              <span className="text-xs text-navy-400">
                {INVOICE_STATUS_LABELS[item.status]} {formatDate(item.quoteDecidedDate)}
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-navy-500">
            {summary && <span className={cn(summary.over && "font-semibold text-brick-600")}>{summary.text}</span>}
            {summary?.over && <span className="text-brick-600"> — over estimate</span>}
            {item.timeEntryCount > 0 && (
              <button
                type="button"
                onClick={() => setShowLog((v) => !v)}
                className="ml-1 inline-flex items-center gap-0.5 text-navy-400 underline-offset-2 hover:text-navy-700 hover:underline cursor-pointer"
              >
                · {item.timeEntryCount} time {item.timeEntryCount === 1 ? "entry" : "entries"}
                <ChevronRight size={12} className={cn("transition-transform", showLog && "rotate-90")} />
              </button>
            )}
            {isOpenQuote && item.quoteValidUntil && (
              <span className={cn(pastValidUntil ? "font-semibold text-brick-600" : "text-navy-400")}>
                {summary && " · "}
                {pastValidUntil ? "Expired" : "Valid until"} {formatDate(item.quoteValidUntil)}
              </span>
            )}
            {item.quotedAmount !== null && !isQuote && (
              <span className={cn(overQuote ? "font-semibold text-brick-600" : "text-navy-400")}>
                {summary && " · "}
                Quoted {formatCurrency(item.quotedAmount)}
                {item.quotedHours !== null && ` (${Number(item.quotedHours)}h)`}
                {overQuote && " — over quote"}
              </span>
            )}
            {isBilled && (
              <span className="text-navy-400">
                {summary && " · "}
                Invoiced {item.invoicedDate ? formatDate(item.invoicedDate) : ""}
                {item.invoiceRef && ` · ${item.invoiceRef}`}
              </span>
            )}
          </p>
          {item.description && <p className="mt-1 text-xs text-navy-400 line-clamp-2">{item.description}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-3 sm:shrink-0 sm:flex-nowrap">
          {isOpenQuote && (
            <button
              type="button"
              disabled={accepting}
              onClick={() => startAccept(async () => setWorkItemStatus(clientId, item.id, "NOT_INVOICED"))}
              title="The client said yes — move this into billable work (In progress)"
              className="flex items-center gap-1 rounded-lg border border-sage-100 bg-sage-100 px-2.5 py-1 text-xs font-medium text-sage-600 hover:border-sage-600 cursor-pointer disabled:opacity-50"
            >
              <Check size={13} /> Accept
            </button>
          )}
          {canLogTime && !logging && (
            <button
              type="button"
              onClick={() => setLogging(true)}
              className="flex items-center gap-1 rounded-lg border border-navy-200 px-2.5 py-1 text-xs font-medium text-navy-600 hover:border-navy-400 hover:bg-navy-100/50 cursor-pointer"
            >
              <Clock size={13} /> Log time
            </button>
          )}
          <div className="text-right">
            <p className="font-heading text-base text-navy-900 tabular-nums">
              {formatCurrency(isQuote ? quoteValue(item) : item.amount)}
            </p>
            {isQuote && <p className="text-[11px] text-navy-400">quoted</p>}
            {estimatedAmount !== null && (
              <p className="text-[11px] text-navy-400 tabular-nums">est. {formatCurrency(estimatedAmount)}</p>
            )}
          </div>
          <WorkItemStatusSelect clientId={clientId} item={item} />
          <div className="flex items-center gap-0.5 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100 transition-opacity">
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="p-1.5 text-navy-300 hover:text-navy-600 cursor-pointer"
              aria-label="Edit work item"
            >
              <Pencil size={14} />
            </button>
            <button
              type="button"
              onClick={() => {
                const note =
                  isQuote
                    ? " To keep a record of a quote the client turned down, mark it Declined instead."
                    : item.timeEntryCount > 0 ? " Its logged time stays on the Hours & costs page as unbilled hours." : "";
                if (!window.confirm(`Delete "${item.label}"? This can't be undone.${note}`)) return;
                startTransition(async () => deleteInvoice(clientId, item.id));
              }}
              className="p-1.5 text-navy-300 hover:text-brick-600 cursor-pointer"
              aria-label="Delete work item"
            >
              <Trash2 size={14} />
            </button>
          </div>
        </div>
      </div>
      {logging && <LogTimeForm clientId={clientId} item={item} today={today} onDone={() => setLogging(false)} />}
      {showLog && timeEntries.length > 0 && <TimeLogList clientId={clientId} entries={timeEntries} canEdit={!isBilled} />}
    </div>
  );
}
