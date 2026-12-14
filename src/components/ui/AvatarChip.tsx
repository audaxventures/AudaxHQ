import { entityColorClass, initials } from "@/lib/avatar";
import { cn } from "@/lib/cn";
import type { EntityColor } from "@/lib/types";

/**
 * A company's chip: its uploaded logo when there is one (migration 059),
 * otherwise its initials on its colour. Size comes from `className`
 * (default 32px).
 */
export function AvatarChip({
  name,
  color,
  logoUrl,
  className,
}: {
  name: string;
  color?: EntityColor | null;
  logoUrl?: string | null;
  className?: string;
}) {
  if (logoUrl) {
    return (
      <div
        className={cn(
          "flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-[10px] border border-navy-100 bg-white",
          className
        )}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- user-uploaded logo of unknown dimensions, from public storage */}
        <img src={logoUrl} alt={`${name} logo`} className="h-full w-full object-contain p-[12%]" loading="lazy" />
      </div>
    );
  }
  return (
    <div
      className={cn(
        "flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] font-heading text-xs font-semibold text-cream-50",
        entityColorClass(color, name),
        className
      )}
    >
      {initials(name)}
    </div>
  );
}
