import { Suspense } from "react";
import { ListSearch } from "@/components/ui/ListSearch";
import { SegmentedLinks } from "@/components/ui/EntityList";

function buildHref(current: Record<string, string | undefined>, key: string, value: string | undefined) {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(current)) {
    if (v && k !== key) params.set(k, v);
  }
  if (value) params.set(key, value);
  const qs = params.toString();
  return qs ? `/partners?${qs}` : "/partners";
}

export function PartnerFilterBar({ status, q }: { status?: string; q?: string }) {
  const current = { status, q };
  return (
    <div className="mb-5 flex flex-wrap items-center gap-3">
      <Suspense>
        <ListSearch placeholder="Search partners or contacts…" />
      </Suspense>
      <SegmentedLinks
        label="Status"
        items={[
          { label: "Active", href: buildHref(current, "status", undefined), active: !status },
          { label: "All partners", href: buildHref(current, "status", "all"), active: status === "all" },
        ]}
      />
    </div>
  );
}
