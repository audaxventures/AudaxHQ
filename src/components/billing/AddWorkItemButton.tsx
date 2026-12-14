"use client";

import { useState } from "react";
import { FileText, Plus } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { WorkItemForm, type ClientOption } from "@/components/billing/WorkItemForm";

/** "Add work item" / "New quote" on the cross-client Billing page — the form picks the client itself. */
export function AddWorkItemButton({ clients, quote = false }: { clients: ClientOption[]; quote?: boolean }) {
  const [open, setOpen] = useState(false);
  const title = quote ? "New quote" : "Add work item";
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={
          quote
            ? "flex items-center gap-1.5 rounded-xl border border-navy-200 bg-white px-4 py-2.5 text-sm font-medium text-navy-700 shadow-sm hover:border-navy-400 cursor-pointer"
            : "flex items-center gap-1.5 rounded-xl bg-navy-900 px-4 py-2.5 text-sm font-medium text-cream-50 shadow-sm hover:bg-navy-800 cursor-pointer"
        }
      >
        {quote ? <FileText size={16} /> : <Plus size={16} />} {title}
      </button>
      {open && (
        <Modal onClose={() => setOpen(false)} title={title}>
          <WorkItemForm clients={clients} quote={quote} onDone={() => setOpen(false)} />
        </Modal>
      )}
    </>
  );
}
