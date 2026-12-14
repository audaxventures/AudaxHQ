import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/cn";

/**
 * The shared list layout for the Clients, Leads and Partners pages: one
 * white panel, rows split by hairlines, and — from `sm` up — column labels
 * aligned to the same grid template as the rows.
 *
 * `columns` is a Tailwind grid-template class applied from `sm` up, e.g.
 * "sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto]". The last column is
 * always the chevron.
 */
export function EntityList({
  columns,
  labels,
  count,
  noun,
  children,
}: {
  columns: string;
  /** One label per column except the chevron; the first is the record column. `right` aligns a figures column. */
  labels: { text: string; right?: boolean }[];
  count: number;
  /** Singular/plural for the count beside the first label, e.g. ["client", "clients"]. */
  noun: [string, string];
  children: React.ReactNode;
}) {
  return (
    <div className="overflow-hidden rounded-2xl border border-navy-100 bg-white shadow-[0_1px_2px_rgba(16,29,51,0.04),0_8px_24px_-16px_rgba(16,29,51,0.15)]">
      <div
        className={cn(
          "hidden items-center gap-4 border-b border-navy-100 bg-cream-50/70 px-5 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-navy-400 sm:grid",
          columns
        )}
      >
        {labels.map((label, i) => (
          <span key={label.text} className={cn(label.right && "text-right")}>
            {label.text}
            {i === 0 && (
              <span className="ml-1.5 font-medium normal-case tracking-normal text-navy-300">
                · {count} {count === 1 ? noun[0] : noun[1]}
              </span>
            )}
          </span>
        ))}
        <span className="w-4" />
      </div>
      <ul className="divide-y divide-navy-100">{children}</ul>
    </div>
  );
}

/** One row: a link to the record, laid out on the list's grid from `sm` up and stacked on phones. */
export function EntityListRow({
  href,
  columns,
  children,
}: {
  href: string;
  columns: string;
  children: React.ReactNode;
}) {
  return (
    <li>
      <Link
        href={href}
        className={cn(
          "group flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3.5 transition-colors hover:bg-cream-100/60 sm:grid",
          columns
        )}
      >
        {children}
        <ChevronRight
          size={16}
          className="ml-auto hidden shrink-0 text-navy-300 transition-colors group-hover:text-navy-600 sm:block"
        />
      </Link>
    </li>
  );
}

/** The record column: chip, name, contact, and any inline extras (status chip, hot flame). */
export function EntityNameCell({
  chip,
  name,
  contact,
  before,
  after,
}: {
  chip: React.ReactNode;
  name: string;
  contact: string | null;
  before?: React.ReactNode;
  after?: React.ReactNode;
}) {
  return (
    <div className="flex w-full min-w-0 items-center gap-3 sm:w-auto">
      {before}
      {chip}
      <div className="min-w-0">
        <div className="flex min-w-0 items-center gap-2">
          <p className="truncate text-sm font-semibold text-navy-900">{name}</p>
          {after}
        </div>
        {contact && <p className="truncate text-xs text-navy-500">{contact}</p>}
      </div>
    </div>
  );
}

/** A segmented filter control — links, so filters stay in the URL. */
export function SegmentedLinks({
  items,
  label,
}: {
  items: { href: string; label: string; active: boolean }[];
  label: string;
}) {
  return (
    <nav
      aria-label={label}
      className="flex shrink-0 items-center gap-0.5 overflow-x-auto rounded-xl border border-navy-100 bg-white p-1 shadow-[0_1px_2px_rgba(16,29,51,0.04)]"
    >
      {items.map((item) => (
        <Link
          key={item.label}
          href={item.href}
          aria-current={item.active ? "page" : undefined}
          className={cn(
            "rounded-lg px-3 py-1.5 text-sm font-medium whitespace-nowrap transition-colors",
            item.active ? "bg-navy-900 text-cream-50" : "text-navy-600 hover:bg-cream-100 hover:text-navy-900"
          )}
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );
}
