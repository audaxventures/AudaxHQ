// Server-only: company logos for clients, leads and partners (migration 059).
// Stored in the public business-assets bucket alongside the workspace logo,
// so they render straight from their public URL with no signed URL needed.

import { supabase, BUSINESS_ASSETS_BUCKET } from "@/lib/storage";

export type CompanyKind = "client" | "lead" | "partner";

export function companyLogoUrl(path: unknown): string | null {
  if (typeof path !== "string" || !path) return null;
  return supabase.storage.from(BUSINESS_ASSETS_BUCKET).getPublicUrl(path).data.publicUrl;
}
