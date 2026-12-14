"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { WorkItemForm, type ClientOption } from "@/components/billing/WorkItemForm";

/** "Add work item" on the cross-client Billing page — the form picks the client itself. */
export function AddWorkItemButton({ clients }: { clients: ClientOption[] }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex items-center gap-1.5 rounded-xl bg-navy-900 px-4 py-2.5 text-sm font-medium text-cream-50 shadow-sm hover:bg-navy-800 cursor-pointer"
      >
        <Plus size={16} /> Add work item
      </button>
      {open && (
        <Modal onClose={() => setOpen(false)} title="Add work item">
          <WorkItemForm clients={clients} onDone={() => setOpen(false)} />
        </Modal>
      )}
    </>
  );
}
