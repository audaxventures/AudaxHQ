import Link from "next/link";
import { Receipt } from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { AvatarChip } from "@/components/ui/AvatarChip";
import { FinanceTabs } from "@/components/finance/FinanceTabs";
import { AddWorkItemButton } from "@/components/billing/AddWorkItemButton";
import { RetainersPanel } from "@/components/billing/RetainersPanel";
import { WorkItemRow } from "@/components/billing/WorkItemRow";
import {
  getBillingSummary,
  listRetainers,
  listTimeEntriesForWorkItems,
  listWorkItems,
  type WorkItem,
} from "@/lib/data/billing";
import { getBusinessToday } from "@/lib/data/businesses";
import { ensureRecurringInvoicesForAllActiveClients, listClients } from "@/lib/data/clients";
import { requireOwner } from "@/lib/currentUser";
import { formatCurrency } from "@/lib/format";
import { cn } from "@/lib/cn";
import { acceptedValue, quoteValue, type InvoiceStatus } from "@/lib/types";

type View = "ready" | "progress" | "accepted" | "quotes" | "invoiced";

const VIEWS: Record<View, { label: string; statuses: InvoiceStatus[]; empty: { title: string; description: string } }> = {
  ready: {
    label: "Ready to invoice",
    statuses: ["READY_TO_INVOICE"],
    empty: {
      title: "Nothing waiting to be invoiced",
      description: "When a piece of work is ready to bill, set its status to Ready to invoice and it'll show up here.",
    },
  },
  progress: {
    label: "In progress",
    statuses: ["NOT_INVOICED"],
    empty: {
      title: "No work in progress",
      description: "Add a work item for anything billable you're working on — hourly or project-based.",
    },
  },
  accepted: {
    label: "Accepted",
    statuses: ["ACCEPTED"],
    empty: {
      title: "Nothing accepted and waiting to start",
      description:
        "When a client accepts a quote but the work won't start yet, it waits here. Use Start work when it begins and it moves into In progress.",
    },
  },
  quotes: {
    label: "Quotes",
    statuses: ["QUOTE_SENT", "QUOTE_DRAFT"],
    empty: {
      title: "No open quotes",
      description:
        "Use New quote to track work you've proposed to a client. When they accept, it moves into Accepted until the work starts. Declined and expired quotes stay on each client's Billing tab.",
    },
  },
  invoiced: {
    label: "Invoiced",
    statuses: ["INVOICED", "PAID"],
    empty: {
      title: "Nothing invoiced yet",
      description: "Work you've marked Invoiced shows up here, most recent first.",
    },
  },
};

/** Groups items by client, keeping the incoming order of first appearance (oldest-waiting first for unbilled views). */
function groupByClient(items: WorkItem[]) {
  const groups = new Map<string, { clientId: string; clientName: string; clientColor: WorkItem["clientColor"]; clientLogoUrl: string | null; clientHourlyRate: string | null; items: WorkItem[] }>();
  for (const item of items) {
    let group = groups.get(item.clientId);
    if (!group) {
      group = {
        clientId: item.clientId,
        clientName: item.clientName,
        clientColor: item.clientColor,
        clientLogoUrl: item.clientLogoUrl,
        clientHourlyRate: item.clientHourlyRate,
        items: [],
      };
      groups.set(item.clientId, group);
    }
    group.items.push(item);
  }
  return [...groups.values()];
}

export default async function BillingPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const { view: rawView } = await searchParams;
  const user = await requireOwner();
  const view: View = rawView === "progress" || rawView === "accepted" || rawView === "quotes" || rawView === "invoiced" ? rawView : "ready";

  const today = await getBusinessToday(user.businessId);
  // Make sure this month's retainer entries exist even if the dashboard hasn't been opened yet this month.
  await ensureRecurringInvoicesForAllActiveClients(user.businessId, today);
  const [items, summary, clients, retainers] = await Promise.all([
    listWorkItems(user.businessId, VIEWS[view].statuses, { limit: view === "invoiced" ? 100 : undefined }),
    getBillingSummary(user.businessId),
    listClients(user.businessId),
    listRetainers(user.businessId, today),
  ]);
  const timeEntries = await listTimeEntriesForWorkItems(
    user.businessId,
    items.filter((i) => i.timeEntryCount > 0).map((i) => i.id)
  );

  const groups = groupByClient(items);
  const clientOptions = clients
    .filter((c) => c.status !== "CHURNED")
    .map((c) => ({ id: c.id, companyName: c.companyName, hourlyRate: c.hourlyRate }));

  const counts: Record<View, number | null> = {
    ready: summary.readyCount,
    progress: summary.inProgressCount,
    accepted: summary.acceptedCount,
    quotes: summary.openQuoteCount,
    invoiced: null,
  };

  return (
    <div>
      <PageHeader
        icon={Receipt}
        tone="burnt"
        eyebrow="Billing & Hours"
        title="Billing"
        description="The work you're doing for each client, and what still needs to be invoiced."
        action={
          <div className="flex flex-wrap gap-2">
            <AddWorkItemButton clients={clientOptions} quote />
            <AddWorkItemButton clients={clientOptions} />
          </div>
        }
      />
      <FinanceTabs active="billing" />

      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card tone={summary.readyCount > 0 ? "burnt" : "slate"} variant="solid" className="p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-navy-600">Ready to invoice</p>
          <p className="mt-1 font-heading text-2xl font-semibold text-navy-900 tabular-nums">
            {formatCurrency(summary.readyTotal)}
          </p>
          <p className="mt-0.5 text-xs text-navy-500">
            {summary.readyCount === 0
              ? "You're all caught up"
              : `${summary.readyCount} ${summary.readyCount === 1 ? "item" : "items"} across ${summary.readyClientCount} ${summary.readyClientCount === 1 ? "client" : "clients"}`}
          </p>
        </Card>
        <Card tone="slate" variant="solid" className="p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-navy-600">In progress</p>
          <p className="mt-1 font-heading text-2xl font-semibold text-navy-900 tabular-nums">
            {formatCurrency(summary.inProgressTotal)}
          </p>
          <p className="mt-0.5 text-xs text-navy-500">
            {summary.inProgressCount} {summary.inProgressCount === 1 ? "item" : "items"} underway
          </p>
        </Card>
        <Card tone="slate" variant="solid" className="p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-navy-600">Accepted, not started</p>
          <p className="mt-1 font-heading text-2xl font-semibold text-navy-900 tabular-nums">
            {formatCurrency(summary.acceptedTotal)}
          </p>
          <p className="mt-0.5 text-xs text-navy-500">
            {summary.acceptedCount === 0
              ? "Nothing waiting to start"
              : `${summary.acceptedCount} ${summary.acceptedCount === 1 ? "item" : "items"} waiting to start`}
          </p>
        </Card>
        <Card tone="slate" variant="solid" className="p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-navy-600">Open quotes</p>
          <p className="mt-1 font-heading text-2xl font-semibold text-navy-900 tabular-nums">
            {formatCurrency(summary.openQuoteTotal)}
          </p>
          <p className="mt-0.5 text-xs text-navy-500">
            {summary.openQuoteCount === 0
              ? "Nothing quoted right now"
              : `${summary.sentQuoteCount} sent, waiting on an answer` +
                (summary.openQuoteCount > summary.sentQuoteCount
                  ? ` · ${summary.openQuoteCount - summary.sentQuoteCount} draft`
                  : "")}
          </p>
        </Card>
      </div>

      <RetainersPanel retainers={retainers} today={today} />

      <div className="mb-5 flex flex-wrap gap-2" role="tablist">
        {(Object.keys(VIEWS) as View[]).map((key) => {
          const active = key === view;
          const count = counts[key];
          return (
            <Link
              key={key}
              href={key === "ready" ? "/billing" : `/billing?view=${key}`}
              role="tab"
              aria-selected={active}
              className={cn(
                "flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium transition-colors",
                active ? "bg-navy-900 text-cream-50" : "bg-white text-navy-600 border border-navy-100 hover:border-navy-300"
              )}
            >
              {VIEWS[key].label}
              {count !== null && count > 0 && (
                <span
                  className={cn(
                    "rounded-full px-1.5 text-xs tabular-nums",
                    active ? "bg-white/20" : key === "ready" ? "bg-burnt-100 text-burnt-700" : "bg-navy-100"
                  )}
                >
                  {count}
                </span>
              )}
            </Link>
          );
        })}
      </div>

      {groups.length === 0 ? (
        <EmptyState title={VIEWS[view].empty.title} description={VIEWS[view].empty.description} />
      ) : (
        <div className="space-y-5">
          {groups.map((group) => {
            const subtotal = group.items.reduce(
              (sum, i) => sum + (view === "quotes" ? quoteValue(i) : view === "accepted" ? acceptedValue(i) : Number(i.amount)),
              0
            );
            return (
              <Card key={group.clientId} className="p-4 sm:p-5">
                <div className="mb-3 flex items-center justify-between gap-3">
                  <Link href={`/clients/${group.clientId}`} className="flex min-w-0 items-center gap-3 group/client">
                    <AvatarChip name={group.clientName} color={group.clientColor} logoUrl={group.clientLogoUrl} />
                    <span className="truncate font-heading text-base font-medium text-navy-900 group-hover/client:text-burnt-600 transition-colors">
                      {group.clientName}
                    </span>
                  </Link>
                  <div className="shrink-0 text-right">
                    <p className="font-heading text-lg text-navy-900 tabular-nums">{formatCurrency(subtotal)}</p>
                    <p className="text-xs text-navy-400">
                      {group.items.length} {group.items.length === 1 ? "item" : "items"}
                    </p>
                  </div>
                </div>
                <div className="space-y-2">
                  {group.items.map((item) => (
                    <WorkItemRow
                      key={item.id}
                      clientId={group.clientId}
                      item={item}
                      defaultHourlyRate={group.clientHourlyRate}
                      timeEntries={timeEntries.filter((e) => e.workItemId === item.id)}
                      today={today}
                      nudgeDays={user.business.readyToInvoiceNudgeDays}
                      quoteFollowUpDays={user.business.quoteFollowUpDays}
                    />
                  ))}
                </div>
              </Card>
            );
          })}
          {view === "invoiced" && items.length === 100 && (
            <p className="text-center text-xs text-navy-400">Showing the 100 most recent invoiced items.</p>
          )}
        </div>
      )}
    </div>
  );
}
