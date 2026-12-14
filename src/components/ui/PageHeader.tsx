import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/cn";
import { ICON_TONE_CLASSES, type IconTone } from "@/lib/tone";

/**
 * The signature header every page opens with — a warm gradient banner
 * (see `.signature-header` in globals.css) with the page's icon, title and
 * primary actions. `meta` sits under the title for badges, contact details
 * and the like on record pages (client, lead, partner).
 */
export function PageHeader({
  eyebrow,
  title,
  description,
  action,
  meta,
  media,
  icon: Icon,
  tone = "burnt",
  className,
}: {
  eyebrow?: React.ReactNode;
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  meta?: React.ReactNode;
  /** Replaces the icon tile — e.g. a record's logo or initials chip. */
  media?: React.ReactNode;
  icon?: LucideIcon;
  tone?: IconTone;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "signature-header relative mb-8 overflow-hidden rounded-[28px] border border-burnt-100 px-5 py-6 shadow-[0_1px_2px_rgba(16,29,51,0.04),0_12px_32px_-18px_rgba(156,68,22,0.35)] sm:px-8 sm:py-7",
        className
      )}
    >
      {/* Concentric rings — the logo's motif, kept faint so it never competes with the title. */}
      <div aria-hidden className="pointer-events-none absolute -right-16 -top-20 hidden sm:block">
        <div className="h-64 w-64 rounded-full border-[14px] border-burnt-300/20" />
        <div className="absolute inset-10 rounded-full border-[10px] border-burnt-400/15" />
        <div className="absolute inset-[4.5rem] rounded-full bg-burnt-300/15" />
      </div>

      <div className="relative flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex min-w-0 items-start gap-4">
          {media && <div className="shrink-0 rounded-[18px] ring-4 ring-white/60 shadow-[0_6px_16px_-8px_rgba(16,29,51,0.35)]">{media}</div>}
          {!media && Icon && (
            <div
              className={cn(
                "flex h-12 w-12 shrink-0 items-center justify-center rounded-[14px] shadow-[0_6px_16px_-8px_rgba(16,29,51,0.35)] ring-4 ring-white/60",
                ICON_TONE_CLASSES[tone]
              )}
            >
              <Icon size={22} />
            </div>
          )}
          <div className="min-w-0">
            {eyebrow && (
              <p className="mb-1.5 text-xs font-semibold uppercase tracking-[0.15em] text-burnt-600">{eyebrow}</p>
            )}
            <h1 className="font-heading text-3xl font-medium leading-tight text-navy-900 text-balance sm:text-4xl">
              {title}
            </h1>
            {description && <p className="mt-2 max-w-2xl text-navy-600">{description}</p>}
            {meta && <div className="mt-3">{meta}</div>}
          </div>
        </div>
        {/* Outline buttons are transparent by default — give them a solid
            backing here so they read clearly against the gradient. */}
        {action && <div className="relative shrink-0 [&_.bg-transparent]:bg-white/85">{action}</div>}
      </div>
    </div>
  );
}
