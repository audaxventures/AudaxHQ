"use client";

import { useState, useTransition } from "react";
import { Input, Label, FieldGroup } from "@/components/ui/Field";
import { Button } from "@/components/ui/Button";
import { updateReadyToInvoiceNudgeDays } from "@/app/(app)/settings/actions";

/** Settings → Invoicing: the "Ready to invoice" reminder threshold (Business.readyToInvoiceNudgeDays). */
export function ReadyToInvoiceNudgeForm({ days }: { days: number }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [value, setValue] = useState(String(days));

  return (
    <form
      action={(formData) => {
        setError(null);
        setSaved(false);
        startTransition(async () => {
          const result = await updateReadyToInvoiceNudgeDays(formData);
          if (result.error) setError(result.error);
          else setSaved(true);
        });
      }}
      className="max-w-md space-y-4"
    >
      <FieldGroup>
        <Label htmlFor="nudgeDays">Flag after (days)</Label>
        <Input
          id="nudgeDays"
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
      <p className="text-xs text-navy-400">
        Work marked Ready to invoice for {Number(value) > 0 ? value : "—"} {Number(value) === 1 ? "day" : "days"} or more is
        highlighted on the Billing page and flagged on the dashboard. Your Daily Brief always lists everything that&apos;s ready.
      </p>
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
