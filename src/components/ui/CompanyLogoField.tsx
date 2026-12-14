"use client";

import { useRef, useState, useTransition } from "react";
import { ImagePlus } from "lucide-react";
import { AvatarChip } from "@/components/ui/AvatarChip";
import { removeCompanyLogo, uploadCompanyLogo } from "@/lib/actions/companyLogos";
import { ALLOWED_LOGO_EXTENSIONS } from "@/lib/businessLogo";
import type { CompanyKind } from "@/lib/companyLogo";
import type { EntityColor } from "@/lib/types";

/** Upload / replace / remove a client's, lead's or partner's company logo — on the record's info tab. */
export function CompanyLogoField({
  kind,
  id,
  name,
  color,
  logoUrl,
}: {
  kind: CompanyKind;
  id: string;
  name: string;
  color: EntityColor | null;
  logoUrl: string | null;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  return (
    <div className="flex items-center gap-4">
      <AvatarChip name={name} color={color} logoUrl={logoUrl} className="h-16 w-16 rounded-2xl text-lg" />
      <div className="min-w-0 flex-1">
        <form
          ref={formRef}
          action={(formData) => {
            setError(null);
            const file = formData.get("file");
            if (!(file instanceof File) || file.size === 0) return;
            startTransition(async () => {
              try {
                await uploadCompanyLogo(kind, id, formData);
                formRef.current?.reset();
              } catch (e) {
                setError(e instanceof Error ? e.message : "Upload failed.");
              }
            });
          }}
          className="flex flex-wrap items-center gap-2"
        >
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-navy-100 px-3 py-1.5 text-sm font-medium text-navy-700 hover:bg-navy-200">
            <ImagePlus size={15} />
            {pending ? "Uploading…" : logoUrl ? "Replace logo" : "Upload logo"}
            <input
              type="file"
              name="file"
              accept={ALLOWED_LOGO_EXTENSIONS.map((ext) => `.${ext}`).join(",")}
              disabled={pending}
              className="hidden"
              onChange={(e) => e.currentTarget.form?.requestSubmit()}
            />
          </label>
          {logoUrl && (
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                setError(null);
                startTransition(async () => {
                  try {
                    await removeCompanyLogo(kind, id);
                  } catch (e) {
                    setError(e instanceof Error ? e.message : "Couldn't remove the logo.");
                  }
                });
              }}
              className="rounded-lg border border-navy-200 px-3 py-1.5 text-sm font-medium text-navy-600 hover:bg-navy-100 cursor-pointer disabled:opacity-50"
            >
              Remove
            </button>
          )}
        </form>
        <p className="mt-1.5 text-xs text-navy-400">
          Shown on lists, the dashboard and Billing. PNG, JPG, SVG or WebP · 5MB max.
          {!logoUrl && " Until you add one, their coloured initials are used."}
        </p>
        {error && <p className="mt-1 text-xs text-brick-600">{error}</p>}
      </div>
    </div>
  );
}
