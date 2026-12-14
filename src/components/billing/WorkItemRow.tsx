"use client";

import { useState, useTransition } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { formatCurrency, formatDate } from "@/lib/format";
import { cn } from "@/lib/cn";
import { INVOICE_STATUS_LABELS, INVOICE_STATUS_ORDER, type Invoice, type InvoiceStatus } from "@/lib/types";
import { deleteInvoice, setWorkItemStatus } from "@/app/(app)/clients/actions";
import { WorkItemForm } from "@/components/billing/WorkItemForm";

const STATUS_PILL_CLASSES: Record<InvoiceStatus, string> = {
  NOT_INVOICED: "border-navy-200 bg-white text-navy-700",
  READY_TO_INVOICE: "border-burnt-300 bg-burnt-100 text-burnt-700",
  INVOICED: "border-sage-100 bg-sage-100 text-sage-600",
  PAID: "border-sage-100 bg-sage-100 text-sage-600",
};

/** The one-click status control — a native select styled as a status pill, so changing status never needs the edit form. */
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
        "cursor-pointer appearance-none rounded-full border px-3 py-1 pr-7 text-xs font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-burnt-100 disabled:opacity-60",
        "bg-[url('data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 20 20%22 fill=%22%2355637a%22><path fill-rule=%22evenodd%22 d=%22M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.24 4.5a.75.75 0 01-1.08 0l-4.24-4.5a.75.75 0 01.02-1.06z%22 clip-rule=%22evenodd%22/></svg>')] bg-no-repeat bg-[right_0.45rem_center] bg-[length:0.85rem]",
        STATUS_PILL_CLASSES[status]
      )}
    >
      {INVOICE_STATUS_ORDER.map((s) => (
        <option key={s} value={s}>
          {INVOICE_STATUS_LABELS[s]}
        </option>
      ))}
    </select>
  );
}

function hoursSummary(item: Invoice): { text: string; over: boolean } | null {
  const est = item.estimatedHours !== null ? Number(item.estimatedHours) : null;
  if (item.invoiceType === "HOURLY") {
    const hours = item.hours !== null ? Number(item.hours) : 0;
    const rate = formatCurrency(item.hourlyRate ?? 0);
    const base = `${hours}h × ${rate}/hr`;
    if (est === null) return { text: base, over: false };
    return { text: `${base} · est. ${est}h`, over: hours > est };
  }
  return est === null ? null : { text: `est. ${est}h`, over: false };
}

export function WorkItemRow({
  clientId,
  item,
  defaultHourlyRate,
}: {
  clientId: string;
  item: Invoice;
  defaultHourlyRate?: string | number | null;
}) {
  const [editing, setEditing] = useState(false);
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
  const estimatedAmount =
    item.invoiceType === "HOURLY" && !Number(item.hours) && item.estimatedHours && Number(item.hourlyRate)
      ? Number(item.estimatedHours) * Number(item.hourlyRate)
      : null;

  return (
    <div className="group flex flex-col gap-2 rounded-xl border border-navy-100 bg-white px-4 py-3 sm:flex-row sm:items-center sm:gap-4">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm font-medium text-navy-900">{item.label}</p>
          <Badge tone={item.periodMonth !== null ? "gold" : item.invoiceType === "HOURLY" ? "slate" : "navy"}>
            {/* Auto-created monthly entries for recurring clients read as a retainer, not a project. */}
            {item.periodMonth !== null ? "Retainer" : item.invoiceType === "HOURLY" ? "Hourly" : "Project"}
          </Badge>
        </div>
        <p className="mt-1 text-xs text-navy-500">
          {summary && <span className={cn(summary.over && "font-semibold text-brick-600")}>{summary.text}</span>}
          {summary?.over && <span className="text-brick-600"> — over estimate</span>}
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
      <div className="flex items-center gap-3 shrink-0">
        <div className="text-right">
          <p className="font-heading text-base text-navy-900 tabular-nums">{formatCurrency(item.amount)}</p>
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
              if (!window.confirm(`Delete "${item.label}"? This can't be undone.`)) return;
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
  );
}
