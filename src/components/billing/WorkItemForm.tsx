"use client";

import { useRef, useState, useTransition } from "react";
import { Check, X } from "lucide-react";
import { Input, Select, Label, FieldGroup, Textarea } from "@/components/ui/Field";
import { formatCurrency, formatDateInput } from "@/lib/format";
import { cn } from "@/lib/cn";
import {
  INVOICE_STATUS_LABELS,
  INVOICE_STATUS_ORDER,
  QUOTE_STATUS_ORDER,
  isQuoteStatus,
  type Invoice,
  type InvoiceStatus,
  type InvoiceType,
} from "@/lib/types";
import { addInvoice, addWorkItemForClient, updateInvoice } from "@/app/(app)/clients/actions";

export interface ClientOption {
  id: string;
  companyName: string;
  hourlyRate: string | null;
}

function TypeToggle({ value, onChange }: { value: InvoiceType; onChange: (type: InvoiceType) => void }) {
  const options: { value: InvoiceType; label: string }[] = [
    { value: "HOURLY", label: "Hourly" },
    { value: "FIXED", label: "Project (fixed fee)" },
  ];
  return (
    <div className="flex rounded-lg border border-navy-200 p-1">
      <input type="hidden" name="invoiceType" value={value} />
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          className={cn(
            "flex-1 rounded-md py-1.5 text-sm font-medium transition-colors cursor-pointer",
            value === o.value ? "bg-navy-900 text-cream-50" : "text-navy-600 hover:bg-navy-100"
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/**
 * Add/edit form for a billing work item or quote (a quote is a work item in
 * one of the quote statuses — see migration 058). Pass `quote` to start a new
 * item as a Draft quote. Three ways to use it:
 * - edit: pass `item` (and its `clientId`);
 * - add on a client's page: pass `clientId`;
 * - add on the cross-client Billing page: pass `clients` to show a client picker.
 */
export function WorkItemForm({
  item,
  clientId,
  clients,
  defaultHourlyRate,
  quote = false,
  onDone,
}: {
  item?: Invoice;
  clientId?: string;
  clients?: ClientOption[];
  defaultHourlyRate?: string | number | null;
  /** New item starts as a Draft quote rather than In-progress work. */
  quote?: boolean;
  onDone: () => void;
}) {
  const isEdit = Boolean(item);
  const formRef = useRef<HTMLFormElement>(null);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [pickedClientId, setPickedClientId] = useState(clientId ?? "");
  const [invoiceType, setInvoiceType] = useState<InvoiceType>(item?.invoiceType ?? "HOURLY");
  const pickedClient = clients?.find((c) => c.id === pickedClientId);
  const fallbackRate = defaultHourlyRate ?? pickedClient?.hourlyRate ?? "";
  const [hours, setHours] = useState(item?.hours ?? "");
  const [rate, setRate] = useState<string>(String(item?.hourlyRate ?? (fallbackRate || "")));
  const [status, setStatus] = useState<InvoiceStatus>(item?.status ?? (quote ? "QUOTE_DRAFT" : "NOT_INVOICED"));
  const [estimate, setEstimate] = useState<string>(item?.estimatedHours ?? "");
  const isQuote = isQuoteStatus(status);
  // Accepted but not started is still priced like the quote: no billable hours yet.
  const isPricedAsQuote = isQuote || status === "ACCEPTED";
  const hourlyTotal = (Number(hours) || 0) * (Number(rate) || 0);
  const hourlyQuote = (Number(estimate) || 0) * (Number(rate) || 0);
  const hoursFromLog = (item?.timeEntryCount ?? 0) > 0;
  const idp = item ? `wi-${item.id}` : "wi-new";

  function onClientChange(id: string) {
    setPickedClientId(id);
    // Prefill the rate from the newly picked client unless one was typed already.
    const next = clients?.find((c) => c.id === id);
    if (!rate && next?.hourlyRate) setRate(next.hourlyRate);
  }

  return (
    <form
      ref={formRef}
      action={(formData) => {
        setError(null);
        startTransition(async () => {
          try {
            if (item && clientId) await updateInvoice(clientId, item.id, formData);
            else if (clientId) await addInvoice(clientId, formData);
            else await addWorkItemForClient(formData);
            onDone();
          } catch (e) {
            setError(e instanceof Error ? e.message : "Couldn't save this work item.");
          }
        });
      }}
      className="space-y-3"
    >
      {clients && !clientId && (
        <FieldGroup>
          <Label htmlFor={`${idp}-client`} required>
            Client
          </Label>
          <Select
            id={`${idp}-client`}
            name="clientId"
            required
            value={pickedClientId}
            onChange={(e) => onClientChange(e.target.value)}
          >
            <option value="" disabled>
              Choose a client…
            </option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.companyName}
              </option>
            ))}
          </Select>
        </FieldGroup>
      )}

      <FieldGroup>
        <Label htmlFor={`${idp}-label`} required>
          What&apos;s the work?
        </Label>
        <Input
          id={`${idp}-label`}
          name="label"
          defaultValue={item?.label}
          placeholder="e.g. Website rebuild, March advisory, Strategy workshop"
          required
        />
      </FieldGroup>

      <TypeToggle value={invoiceType} onChange={setInvoiceType} />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {invoiceType === "HOURLY" ? (
          <>
            {/* A quote has no billable hours yet — it's priced on estimated hours × rate. */}
            {!isPricedAsQuote && (
              <FieldGroup>
                <Label htmlFor={`${idp}-hours`}>Billable hours</Label>
                <Input
                  id={`${idp}-hours`}
                  name="hours"
                  type="number"
                  step="0.25"
                  min="0"
                  value={hours}
                  onChange={(e) => setHours(e.target.value)}
                  placeholder="0"
                  // Once time is logged against the item, its hours come from that log.
                  readOnly={hoursFromLog}
                  className={hoursFromLog ? "bg-navy-100/40 text-navy-500" : undefined}
                />
                {hoursFromLog && <p className="mt-1 text-[11px] text-navy-400">From the time log</p>}
              </FieldGroup>
            )}
            <FieldGroup>
              <Label htmlFor={`${idp}-rate`}>Rate ($/hr)</Label>
              <Input
                id={`${idp}-rate`}
                name="hourlyRate"
                type="number"
                step="0.01"
                min="0"
                value={rate}
                onChange={(e) => setRate(e.target.value)}
                placeholder="0"
              />
            </FieldGroup>
          </>
        ) : (
          <FieldGroup>
            <Label htmlFor={`${idp}-amount`}>{isPricedAsQuote ? "Quoted fee ($)" : "Fee ($)"}</Label>
            <Input
              id={`${idp}-amount`}
              name="amount"
              type="number"
              step="0.01"
              min="0"
              defaultValue={item?.invoiceType === "FIXED" ? item.amount : undefined}
              placeholder="0"
            />
          </FieldGroup>
        )}
        <FieldGroup>
          <Label htmlFor={`${idp}-est`} required={isPricedAsQuote && invoiceType === "HOURLY"}>
            Estimated hours
          </Label>
          <Input
            id={`${idp}-est`}
            name="estimatedHours"
            type="number"
            step="0.25"
            min="0"
            value={estimate}
            onChange={(e) => setEstimate(e.target.value)}
            placeholder={isPricedAsQuote && invoiceType === "HOURLY" ? "0" : "Optional"}
            required={isPricedAsQuote && invoiceType === "HOURLY"}
          />
        </FieldGroup>
      </div>

      {invoiceType === "HOURLY" && isPricedAsQuote && (
        <p className="text-xs text-navy-500">
          Quote: <span className="font-semibold text-navy-900">{formatCurrency(hourlyQuote)}</span>
          {" — estimated hours × rate. Once the work starts, billable hours come from the time you log."}
        </p>
      )}
      {invoiceType === "HOURLY" && !isPricedAsQuote && (
        <p className="text-xs text-navy-500">
          To bill: <span className="font-semibold text-navy-900">{formatCurrency(hourlyTotal)}</span>
          {!hours && " — fill in billable hours, or use Log time on the item as the work happens."}
        </p>
      )}

      <div className="grid grid-cols-2 gap-3">
        <FieldGroup>
          <Label htmlFor={`${idp}-status`}>Status</Label>
          <Select
            id={`${idp}-status`}
            name="status"
            value={status}
            onChange={(e) => setStatus(e.target.value as InvoiceStatus)}
          >
            <optgroup label="Quote">
              {QUOTE_STATUS_ORDER.map((s) => (
                <option key={s} value={s}>
                  {INVOICE_STATUS_LABELS[s]}
                </option>
              ))}
            </optgroup>
            <optgroup label={isQuoteStatus(item?.status ?? status) ? "Accepted — billable work" : "Billable work"}>
              <option value="ACCEPTED">{INVOICE_STATUS_LABELS.ACCEPTED} — not started yet</option>
              {INVOICE_STATUS_ORDER.map((s) => (
                <option key={s} value={s}>
                  {INVOICE_STATUS_LABELS[s]}
                  {s === "PAID" ? " (optional)" : ""}
                </option>
              ))}
            </optgroup>
          </Select>
        </FieldGroup>
        {isQuote && status !== "QUOTE_DRAFT" && (
          <FieldGroup>
            <Label htmlFor={`${idp}-sent`}>Sent on</Label>
            <Input
              id={`${idp}-sent`}
              name="quoteSentDate"
              type="date"
              defaultValue={formatDateInput(item?.quoteSentDate)}
            />
          </FieldGroup>
        )}
        {!isQuote && (isEdit || status === "INVOICED" || status === "PAID") && (
          <FieldGroup>
            <Label htmlFor={`${idp}-ref`}>Invoice # (optional)</Label>
            <Input id={`${idp}-ref`} name="invoiceRef" defaultValue={item?.invoiceRef ?? ""} placeholder="e.g. INV-1042" />
          </FieldGroup>
        )}
      </div>

      {isQuote && (
        <div className="grid grid-cols-2 gap-3">
          <FieldGroup>
            <Label htmlFor={`${idp}-valid`}>Valid until (optional)</Label>
            <Input
              id={`${idp}-valid`}
              name="quoteValidUntil"
              type="date"
              defaultValue={formatDateInput(item?.quoteValidUntil)}
            />
          </FieldGroup>
        </div>
      )}
      {/* Quote dates are kept as-is once a quote becomes billable work. */}
      {!isQuote && item?.quoteSentDate && (
        <input type="hidden" name="quoteSentDate" value={formatDateInput(item.quoteSentDate)} />
      )}
      {!isQuote && item?.quoteValidUntil && (
        <input type="hidden" name="quoteValidUntil" value={formatDateInput(item.quoteValidUntil)} />
      )}

      {/* Dates are kept as-is on edit (the server fills in today when status first reaches Invoiced/Paid). */}
      {item && <input type="hidden" name="invoicedDate" value={formatDateInput(item.invoicedDate)} />}
      {item && <input type="hidden" name="paidDate" value={formatDateInput(item.paidDate)} />}

      <FieldGroup>
        <Label htmlFor={`${idp}-notes`}>Notes (optional)</Label>
        <Textarea
          id={`${idp}-notes`}
          name="description"
          rows={2}
          defaultValue={item?.description ?? ""}
          placeholder="Scope, what's included, anything to remember when invoicing…"
        />
      </FieldGroup>

      {error && <p className="text-sm text-brick-600">{error}</p>}

      <div className="flex gap-2">
        <button
          type="submit"
          disabled={pending}
          className="flex items-center gap-1 rounded-lg bg-navy-900 px-3.5 py-1.5 text-sm font-medium text-cream-50 hover:bg-navy-800 cursor-pointer disabled:opacity-50"
        >
          <Check size={14} /> {isEdit ? "Save" : isQuote ? "Add quote" : "Add work item"}
        </button>
        <button
          type="button"
          onClick={onDone}
          className="flex items-center gap-1 rounded-lg border border-navy-200 px-3.5 py-1.5 text-sm font-medium text-navy-600 hover:bg-navy-100 cursor-pointer"
        >
          <X size={14} /> Cancel
        </button>
      </div>
    </form>
  );
}
