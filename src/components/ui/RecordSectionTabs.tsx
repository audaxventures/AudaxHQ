"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/cn";

const STORAGE_PREFIX = "record-section-tab:";

export type SectionTabColor = "burnt" | "gold" | "sage" | "slate" | "navy" | "blue" | "violet" | "teal";

const TAB_COLOR_CLASSES: Record<SectionTabColor, { icon: string; active: string }> = {
  burnt: { icon: "bg-burnt-100 text-burnt-600", active: "border-burnt-200 bg-burnt-100 text-burnt-700" },
  gold: { icon: "bg-gold-100 text-gold-600", active: "border-gold-600/20 bg-gold-100 text-gold-600" },
  sage: { icon: "bg-sage-100 text-sage-600", active: "border-sage-600/20 bg-sage-100 text-sage-600" },
  slate: { icon: "bg-slate-100 text-slate-600", active: "border-slate-600/20 bg-slate-100 text-slate-600" },
  navy: { icon: "bg-navy-100 text-navy-700", active: "border-navy-200 bg-navy-100 text-navy-800" },
  blue: { icon: "bg-blue-100 text-blue-600", active: "border-blue-600/20 bg-blue-100 text-blue-600" },
  violet: { icon: "bg-violet-100 text-violet-600", active: "border-violet-600/20 bg-violet-100 text-violet-600" },
  teal: { icon: "bg-teal-100 text-teal-600", active: "border-teal-600/20 bg-teal-100 text-teal-600" },
};

export interface SectionTab {
  key: string;
  label: string;
  /** A rendered icon element (e.g. `<Receipt size={15} />`), not the bare component — this is a Client Component, and only rendered elements (not component references) can cross the Server → Client boundary as a prop. */
  icon: React.ReactNode;
  color: SectionTabColor;
  count: number;
  content: React.ReactNode;
}

/**
 * The record page menu (client, lead, partner): a horizontal tab bar right
 * under the page header, where each tab — the record's own details
 * included — opens as its own full view, so nothing sits above the tabs to
 * scroll past. Only the active tab's content renders.
 *
 * The active tab is kept in the URL (`?tab=`), so a refresh or a shared
 * link opens the same tab. Without one, the last tab used is remembered per
 * browser (not per record), so a habitual "I always check Billing first"
 * carries across every record of this type.
 */
export function RecordSectionTabs({ storageKey, tabs }: { storageKey: string; tabs: SectionTab[] }) {
  const [activeKey, setActiveKey] = useState(tabs[0]?.key ?? "");

  useEffect(() => {
    // Server-rendered default is the first tab (the URL query and
    // localStorage are read client-side only) — this corrects it after
    // hydration, so the initial render still matches what the server sent.
    const fromUrl = new URLSearchParams(window.location.search).get("tab");
    const stored = localStorage.getItem(STORAGE_PREFIX + storageKey);
    const next = [fromUrl, stored].find((k) => k && tabs.some((t) => t.key === k));
    // eslint-disable-next-line react-hooks/set-state-in-effect -- syncing from the URL/localStorage, external sources SSR can't see
    if (next) setActiveKey(next);
  }, [storageKey, tabs]);

  function selectTab(key: string) {
    setActiveKey(key);
    localStorage.setItem(STORAGE_PREFIX + storageKey, key);
    const url = new URL(window.location.href);
    url.searchParams.set("tab", key);
    window.history.replaceState(window.history.state, "", url);
  }

  const activeTab = tabs.find((t) => t.key === activeKey) ?? tabs[0];

  return (
    <div>
      {/* Tabs share the bar's width equally (flex-1), each centred in its
          slot, so they spread out on wide screens and condense as it
          narrows. A flex item never shrinks below its content, so once
          they no longer fit the bar scrolls sideways from its left edge;
          the right-edge fade on narrow screens hints that there's more. */}
      <nav
        aria-label="Sections"
        className="-mt-4 mb-6 flex flex-nowrap gap-1 overflow-x-auto rounded-2xl [mask-image:linear-gradient(to_right,black_82%,transparent)] sm:[mask-image:none] border border-navy-100 bg-white/90 p-1.5 shadow-[0_1px_2px_rgba(16,29,51,0.04),0_8px_24px_-16px_rgba(16,29,51,0.25)]"
      >
        {tabs.map((tab) => {
          const active = tab.key === activeTab?.key;
          const colors = TAB_COLOR_CLASSES[tab.color];
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => selectTab(tab.key)}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex flex-1 shrink-0 items-center justify-center gap-2 rounded-xl border px-3 py-2 text-sm font-medium whitespace-nowrap transition-colors cursor-pointer",
                active ? colors.active : "border-transparent text-navy-600 hover:bg-cream-100 hover:text-navy-900"
              )}
            >
              <span
                className={cn(
                  "flex h-7 w-7 shrink-0 items-center justify-center rounded-lg",
                  colors.icon,
                  active && "bg-white/80"
                )}
              >
                {tab.icon}
              </span>
              <span>{tab.label}</span>
              {tab.count > 0 && (
                <span
                  className={cn(
                    "rounded-full px-1.5 py-0.5 text-xs font-semibold tabular-nums",
                    active ? "bg-white/70" : "bg-navy-100 text-navy-500"
                  )}
                >
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </nav>
      {/* Each tab's own content supplies its own card(s) — a shared wrapper
          here would double up the border/shadow around every panel. */}
      <div key={activeTab?.key} className="animate-feature-panel-in">
        {activeTab?.content}
      </div>
    </div>
  );
}
