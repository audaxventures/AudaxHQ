"use client";

import { useState, useTransition } from "react";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { deletePartner } from "@/app/(app)/partners/actions";

export function DeletePartnerButton({ partnerId, companyName }: { partnerId: string; companyName: string }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="flex flex-col items-end gap-1">
      <Button
        variant="danger"
        size="sm"
        type="button"
        disabled={pending}
        onClick={() => {
          const message =
            `Permanently delete ${companyName}?\n\n` +
            "Its commissions, notes, tasks, follow-ups, meeting notes and documents are deleted too. " +
            "Leads it referred are kept, without the referral link. This can't be undone.\n\n" +
            "To keep the history instead, set the partner to Inactive.";
          if (!confirm(message)) return;
          setError(null);
          startTransition(async () => {
            try {
              await deletePartner(partnerId);
              // A full navigation, not router.push: the list must not come from the
              // client router cache, which can still hold the deleted record.
              window.location.assign("/partners");
            } catch (e) {
              setError(e instanceof Error ? e.message : "Couldn't delete this partner.");
            }
          });
        }}
      >
        <Trash2 size={15} /> {pending ? "Deleting…" : "Delete"}
      </Button>
      {error && <p className="max-w-xs text-right text-xs text-brick-600">{error}</p>}
    </div>
  );
}
