"use client";

import { useState, useTransition } from "react";
import { Input, Label, FieldGroup } from "@/components/ui/Field";
import { Button } from "@/components/ui/Button";
import { updateQuoteFollowUpDays, updateReadyToInvoiceNudgeDays } from "@/app/(app)/settings/actions";

type Kind = "ready" | "quote";

const ACTIONS = {
  ready: updateReadyToInvoiceNudgeDays,
  quote: updateQuoteFollowUpDays,
} as const;

function helpText(kind: Kind, value: string) {
  const n = Number(value) > 0 ? value : "—";
  const days = `${n} ${Number(value) === 1 ? "day" : "days"}`;
  return kind === "ready"
    ? `Work marked Ready to invoice for ${days} or more is highlighted on the Billing page and flagged on the dashboard. Your Daily Brief always lists everything that's ready.`
    : `A sent quote with no answer after ${days} is highlighted on the Billing page, flagged on the dashboard and listed in your Daily Brief. Quotes past their valid-until date are flagged too.`;
}

/**
 * Settings → Invoicing: a "flag after N days" reminder threshold — the
 * Ready-to-invoice reminder (Business.readyToInvoiceNudgeDays) or the quote
 * follow-up (Business.quoteFollowUpDays).
 */
export function ReadyToInvoiceNudgeForm({ days, kind = "ready" }: { days: number; kind?: Kind }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [value, setValue] = useState(String(days));
  const fieldId = `${kind}-nudgeDays`;

  return (
    <form
      action={(formData) => {
        setError(null);
        setSaved(false);
        startTransition(async () => {
          const result = await ACTIONS[kind](formData);
          if (result.error) setError(result.error);
          else setSaved(true);
        });
      }}
      className="max-w-md space-y-4"
    >
      <FieldGroup>
        <Label htmlFor={fieldId}>Flag after (days)</Label>
        <Input
          id={fieldId}
          name="nudgeDays"
          type="number"
          min="1"
          max="90"
          step="1"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          className="max-w-32"
          required
        />
      </FieldGroup>
      <p className="text-xs text-navy-400">{helpText(kind, value)}</p>
      {error && <p className="text-sm text-brick-600">{error}</p>}
      <div className="flex items-center gap-3">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save changes"}
        </Button>
        {saved && !pending && <p className="text-sm text-sage-600">Saved.</p>}
      </div>
    </form>
  );
}
