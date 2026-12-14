"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { SidebarNavList } from "@/components/nav/SidebarNavList";
import { cn } from "@/lib/cn";
import type { SessionRole } from "@/lib/types";

const STORAGE_KEY = "sidebar-collapsed";

export function Sidebar({
  role,
  hasPartnersAccess,
  isAdmin,
}: {
  role: SessionRole;
  hasPartnersAccess?: boolean;
  isAdmin?: boolean;
}) {
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    // Server-rendered default is expanded (localStorage doesn't exist during
    // SSR) — this only fires client-side to correct it from a stored
    // preference, so the initial render still matches what was hydrated.
    const stored = localStorage.getItem(STORAGE_KEY);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- syncing from localStorage, an external source SSR can't see
    if (stored === "1") setCollapsed(true);
  }, []);

  function toggle() {
    setCollapsed((prev) => {
      const next = !prev;
      localStorage.setItem(STORAGE_KEY, next ? "1" : "0");
      return next;
    });
  }

  return (
    <aside
      className={cn(
        "sticky top-3 hidden h-[calc(100dvh-1.5rem)] overflow-y-auto overflow-x-hidden bg-navy-900 bg-cover bg-center py-6 shadow-[0_1px_2px_rgba(16,29,51,0.04),0_20px_40px_-24px_rgba(16,29,51,0.45)] transition-[width] duration-200 ease-in-out md:ml-3 md:flex md:shrink-0 md:flex-col md:rounded-[20px]",
        collapsed ? "md:w-[76px] px-2.5" : "md:w-60 px-4"
      )}
      style={{ backgroundImage: "url('/sidebar.png')" }}
    >
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "linear-gradient(180deg, rgba(10,20,36,0.45) 0%, rgba(10,20,36,0.55) 45%, rgba(10,20,36,0.82) 100%)",
        }}
      />
      <button
        type="button"
        onClick={toggle}
        aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        className="absolute right-2 top-2.5 z-10 flex h-5 w-5 items-center justify-center rounded-full border border-navy-200 bg-cream-50 text-navy-600 shadow-sm transition-all hover:bg-white hover:text-navy-900 hover:shadow-md cursor-pointer"
      >
        {collapsed ? <ChevronRight size={11} /> : <ChevronLeft size={11} />}
      </button>
      {/* Product branding only — the workspace's own logo already sits top right
          of every page, so it isn't repeated here. Links home, like most apps' logos. */}
      <div className={cn("relative mb-6 border-b border-navy-800/60 pt-4 pb-5", collapsed ? "px-0" : "px-2")}>
        <Link
          href="/"
          aria-label="Verclara — go to Dashboard"
          title="Dashboard"
          className={cn(
            "flex items-center transition-[filter] brightness-110 hover:brightness-125",
            collapsed && "justify-center"
          )}
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- static brand asset, sized by height */}
          <img
            src={collapsed ? "/favicon.png" : "/hqlogo.png"}
            alt="Verclara"
            className={collapsed ? "h-10 w-10" : "h-12 w-auto"}
          />
        </Link>
      </div>
      <SidebarNavList role={role} hasPartnersAccess={hasPartnersAccess} isAdmin={isAdmin} collapsed={collapsed} />
    </aside>
  );
}
