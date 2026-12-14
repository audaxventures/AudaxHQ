import { sql } from "@/lib/db";
import { supabase, BUSINESS_ASSETS_BUCKET } from "@/lib/storage";
import type { CompanyKind } from "@/lib/companyLogo";

/** The raw storage path of a client's, lead's or partner's logo (null if none, or the record isn't in this business). */
export async function getCompanyLogoPath(kind: CompanyKind, id: string, businessId: string): Promise<string | null> {
  const rows =
    kind === "client"
      ? await sql`select logo_path from clients where id = ${id} and business_id = ${businessId}`
      : kind === "lead"
        ? await sql`select logo_path from leads where id = ${id} and business_id = ${businessId}`
        : await sql`select logo_path from partners where id = ${id} and business_id = ${businessId}`;
  return ((rows[0] as Record<string, unknown> | undefined)?.logo_path as string | null) ?? null;
}

export async function setCompanyLogoPath(
  kind: CompanyKind,
  id: string,
  businessId: string,
  path: string | null
): Promise<void> {
  if (kind === "client") {
    await sql`update clients set logo_path = ${path}, updated_at = now() where id = ${id} and business_id = ${businessId}`;
  } else if (kind === "lead") {
    await sql`update leads set logo_path = ${path}, updated_at = now() where id = ${id} and business_id = ${businessId}`;
  } else {
    await sql`update partners set logo_path = ${path}, updated_at = now() where id = ${id} and business_id = ${businessId}`;
  }
}

/**
 * Whether any record in the business still points at `path`. A lead's logo
 * is shared with the client it converts into (same file), so a replaced or
 * removed logo's file is only deleted once nothing references it.
 */
export async function isCompanyLogoPathInUse(businessId: string, path: string): Promise<boolean> {
  const rows = await sql`
    select 1 from clients where business_id = ${businessId} and logo_path = ${path}
    union all select 1 from leads where business_id = ${businessId} and logo_path = ${path}
    union all select 1 from partners where business_id = ${businessId} and logo_path = ${path}
    limit 1
  `;
  return rows.length > 0;
}

/** Removes a logo file from storage once no client, lead or partner points at it (a converted lead's client shares its file). */
export async function deleteCompanyLogoFileIfUnused(businessId: string, path: string | null): Promise<void> {
  if (!path) return;
  if (await isCompanyLogoPathInUse(businessId, path)) return;
  await supabase.storage.from(BUSINESS_ASSETS_BUCKET).remove([path]);
}
