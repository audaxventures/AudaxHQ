import Link from "next/link";
import { AlertTriangle, Flame } from "lucide-react";
import { AvatarChip } from "@/components/ui/AvatarChip";
import { Card } from "@/components/ui/Card";
import { QuickActionsRow } from "@/components/dashboard/QuickActionsRow";
import { BillableWorkPanel } from "@/components/dashboard/BillableWorkPanel";
import { ClientsPanel } from "@/components/dashboard/ClientsPanel";
import { PipelineSummaryCard } from "@/components/dashboard/PipelineSummaryCard";
import { StatCard } from "@/components/dashboard/StatCard";
import { TodoSnapshotCard } from "@/components/dashboard/TodoSnapshotCard";
import { DashboardItem, DashboardStagger } from "@/components/dashboard/DashboardMotion";
import { PanelHeading } from "@/components/ui/PanelHeading";
import { getDashboardData } from "@/lib/data/dashboard";
import { accessibleClientIdsFor } from "@/lib/data/clientAccess";
import { requireCurrentUser } from "@/lib/currentUser";
import { currentHourInTimezone } from "@/lib/timezone";
import { formatCurrency } from "@/lib/format";
import { cn } from "@/lib/cn";

/** `today` is a YYYY-MM-DD string already resolved in the operator's timezone, so format it as UTC to avoid re-shifting the calendar day. */
function todayLabel(today: string) {
  return new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${today}T00:00:00Z`));
}

function greetingWord(hour: number): string {
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

export default async function DashboardPage() {
  const user = await requireCurrentUser();
  const isOwner = user.role === "OWNER";
  const accessibleClientIds = await accessibleClientIdsFor(user);
  const selfAssigneeId = user.role === "TEAM_MEMBER" ? user.teamMember.id : null;
  const data = await getDashboardData(
    user.businessId,
    isOwner,
    accessibleClientIds,
    selfAssigneeId,
    user.business.readyToInvoiceNudgeDays,
    user.business.quoteFollowUpDays
  );

  // Greet whoever's actually signed in, not always the business owner —
  // business.ownerName is the workspace-level operator name, only correct
  // when the owner themselves is logged in.
  const greetingName = user.role === "TEAM_MEMBER" ? user.teamMember.name : user.business.ownerName;
  const firstName = greetingName.trim().split(/\s+/)[0] || null;
  const hour = currentHourInTimezone(user.business.timezone);

  const overdueFollowUpCount = data.hotFollowUps.filter((f) => f.isOverdue).length;

  const visibleFlags = data.attentionFlags.slice(0, 4);
  const hiddenFlagCount = data.attentionFlags.length - visibleFlags.length;

  return (
    <div>
      <div className="mb-6">
        <p className="text-xs font-medium uppercase tracking-[0.15em] text-burnt-500 mb-2">
          {todayLabel(data.today)}
        </p>
        <h1 className="font-heading text-3xl sm:text-4xl font-medium text-navy-900 leading-tight text-balance">
          {greetingWord(hour)}
          {firstName ? `, ${firstName}` : ""} <span>👋</span>
        </h1>
        <p className="mt-2 text-navy-500">Here&apos;s what&apos;s happening with your business today.</p>
      </div>

      <DashboardStagger>
        <DashboardItem className="mb-6">
          <QuickActionsRow />
        </DashboardItem>

        <DashboardItem className={cn("grid grid-cols-1 gap-5 mb-6", isOwner ? "sm:grid-cols-3" : "sm:grid-cols-2")}>
          {isOwner && (
            <StatCard
              backgroundImage="/revenuebackground-card.png"
              label="Ready to invoice"
              value={formatCurrency(data.billing?.readyTotal ?? 0)}
              caption={
                <span className={(data.billing?.readyCount ?? 0) > 0 ? "text-burnt-600" : "text-navy-500"}>
                  {(data.billing?.readyCount ?? 0) > 0
                    ? `${data.billing?.readyCount} ${data.billing?.readyCount === 1 ? "item" : "items"} to bill`
                    : "Nothing waiting to be billed"}
                </span>
              }
              href="/billing"
              topRight={
                <>
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-navy-500">In progress</p>
                  <p className="text-sm font-semibold text-navy-800 tabular-nums">
                    {formatCurrency(data.billing?.inProgressTotal ?? 0)}
                  </p>
                </>
              }
            />
          )}
          <StatCard
            backgroundImage="/todobackground-card.png"
            label="To-Dos"
            value={data.openTodoCount}
            caption={
              <span className="text-burnt-600">
                {data.dueTodayCount > 0 ? `${data.dueTodayCount} due today` : "Nothing due today"}
              </span>
            }
            href="/todos"
          />
          <StatCard
            backgroundImage="/followupbackground-card.png"
            label="Follow-ups"
            value={data.hotFollowUps.length}
            caption={
              <span className="text-violet-600">
                {overdueFollowUpCount > 0 ? `${overdueFollowUpCount} overdue` : "All caught up"}
              </span>
            }
            href="/follow-ups"
          />
        </DashboardItem>

        {visibleFlags.length > 0 && (
          <DashboardItem className="mb-6">
            <Card tone="burnt" className="px-4 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="flex shrink-0 items-center gap-1.5 text-xs font-semibold text-burnt-700">
                  <AlertTriangle size={14} /> Needs attention
                </span>
                {visibleFlags.map((flag, i) => (
                  <Link
                    key={i}
                    href={flag.href}
                    className="inline-flex items-center gap-1 rounded-full border border-burnt-200 bg-white/70 px-3 py-1 text-xs font-medium text-navy-700 transition-colors hover:bg-white"
                  >
                    {flag.message}
                  </Link>
                ))}
                {hiddenFlagCount > 0 && (
                  <span className="text-xs font-medium text-navy-400">+{hiddenFlagCount} more</span>
                )}
              </div>
            </Card>
          </DashboardItem>
        )}

        <DashboardItem className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
          {/* Owners see their billable work here; billing is owner-only, so team members keep the Clients card. */}
          {isOwner ? (
            <BillableWorkPanel
              items={data.billableWork}
              today={data.today}
              nudgeDays={user.business.readyToInvoiceNudgeDays}
            />
          ) : (
            <ClientsPanel
              recurringClients={data.recurringClients}
              projectClients={data.projectClients}
              hideRate={!isOwner}
            />
          )}

          <TodoSnapshotCard tasks={data.todoSnapshot} today={data.today} overdueTodoCount={data.overdueTodoCount} />
        </DashboardItem>

        <DashboardItem className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <PipelineSummaryCard summary={data.pipelineSummary} />

          <Card tone="sage" className="p-5">
            <PanelHeading icon={Flame} tone="sage" title="Upcoming Follow-ups" />
            {data.hotFollowUps.length === 0 ? (
              <p className="text-sm text-navy-400 py-2">No follow-ups due today. You&apos;re caught up.</p>
            ) : (
              <ul className="divide-y divide-navy-100 -mx-1">
                {data.hotFollowUps.slice(0, 3).map((f) => (
                  <li key={f.id}>
                    <Link
                      href={f.ownerKind === "client" ? `/clients/${f.clientId}` : `/leads/${f.leadId}`}
                      className="flex items-center gap-3 px-1 py-2.5 hover:bg-cream-100/60 rounded-lg transition-colors"
                    >
                      <AvatarChip name={f.ownerName} />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-navy-900 truncate">{f.label}</p>
                        <p className="text-xs text-navy-500 truncate">{f.ownerName}</p>
                      </div>
                      <span
                        className={cn(
                          "text-xs font-medium shrink-0",
                          f.isOverdue ? "text-brick-600" : "text-navy-500"
                        )}
                      >
                        {f.isOverdue ? "Overdue" : "Today"}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            {data.hotFollowUps.length > 3 && (
              <p className="px-1 pt-2 text-xs font-medium text-navy-400">
                +{data.hotFollowUps.length - 3} more
              </p>
            )}
          </Card>
        </DashboardItem>
      </DashboardStagger>
    </div>
  );
}
