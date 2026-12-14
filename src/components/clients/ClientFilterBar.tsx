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
  return qs ? `/clients?${qs}` : "/clients";
}

/** Search, plus status and type as two compact segmented controls. `status` is the effective status ("ACTIVE" by default). */
export function ClientFilterBar({
  status,
  statusParam,
  type,
  q,
}: {
  status: string;
  /** The raw ?status= value — undefined means the Active default. */
  statusParam?: string;
  type?: string;
  q?: string;
}) {
  const current = { status: statusParam, type, q };
  return (
    <div className="mb-5 flex flex-wrap items-center gap-3">
      <Suspense>
        <ListSearch placeholder="Search clients or contacts…" />
      </Suspense>
      <SegmentedLinks
        label="Status"
        items={[
          // Active is the default (no status param); "All" is opt-in.
          { label: "Active", href: buildHref(current, "status", undefined), active: status === "ACTIVE" },
          { label: "Paused", href: buildHref(current, "status", "PAUSED"), active: status === "PAUSED" },
          { label: "Archived", href: buildHref(current, "status", "CHURNED"), active: status === "CHURNED" },
          { label: "All", href: buildHref(current, "status", "ALL"), active: status === "ALL" },
        ]}
      />
      <SegmentedLinks
        label="Type"
        items={[
          { label: "All types", href: buildHref(current, "type", undefined), active: !type },
          { label: "Project", href: buildHref(current, "type", "PROJECT"), active: type === "PROJECT" },
          { label: "Recurring", href: buildHref(current, "type", "RECURRING"), active: type === "RECURRING" },
        ]}
      />
    </div>
  );
}
