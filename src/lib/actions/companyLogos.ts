"use server";

import { revalidatePath } from "next/cache";
import { requireClientAccess, requireLeadAccess, requirePartnerAccess } from "@/lib/currentUser";
import { supabase, BUSINESS_ASSETS_BUCKET } from "@/lib/storage";
import { MAX_LOGO_SIZE_BYTES, isAllowedLogoExtension, newCompanyLogoStoragePath } from "@/lib/businessLogo";
import * as companyLogos from "@/lib/data/companyLogos";
import type { CompanyKind } from "@/lib/companyLogo";

const KINDS: CompanyKind[] = ["client", "lead", "partner"];

/** The same access rule as editing the record's details. */
async function requireAccess(kind: CompanyKind, id: string) {
  if (!KINDS.includes(kind)) throw new Error("Unknown record type.");
  if (kind === "client") return requireClientAccess(id);
  if (kind === "lead") return requireLeadAccess(id);
  return requirePartnerAccess(id);
}

async function deleteFileIfUnused(businessId: string, path: string | null) {
  if (!path) return;
  if (await companyLogos.isCompanyLogoPathInUse(businessId, path)) return;
  await supabase.storage.from(BUSINESS_ASSETS_BUCKET).remove([path]);
}

function revalidate() {
  // Logos show on list pages, record headers, the dashboard and Billing.
  revalidatePath("/", "layout");
}

export async function uploadCompanyLogo(kind: CompanyKind, id: string, formData: FormData) {
  const user = await requireAccess(kind, id);
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) throw new Error("Choose a logo file to upload.");
  if (!isAllowedLogoExtension(file.name)) throw new Error("That file type isn't supported.");
  if (file.size > MAX_LOGO_SIZE_BYTES) throw new Error("File is too large (5MB max).");

  const previousPath = await companyLogos.getCompanyLogoPath(kind, id, user.businessId);
  const path = newCompanyLogoStoragePath(user.businessId, kind, file.name);
  const { error } = await supabase.storage
    .from(BUSINESS_ASSETS_BUCKET)
    .upload(path, file, { contentType: file.type || undefined });
  if (error) throw new Error(error.message);

  await companyLogos.setCompanyLogoPath(kind, id, user.businessId, path);
  await deleteFileIfUnused(user.businessId, previousPath);
  revalidate();
}

export async function removeCompanyLogo(kind: CompanyKind, id: string) {
  const user = await requireAccess(kind, id);
  const previousPath = await companyLogos.getCompanyLogoPath(kind, id, user.businessId);
  await companyLogos.setCompanyLogoPath(kind, id, user.businessId, null);
  await deleteFileIfUnused(user.businessId, previousPath);
  revalidate();
}
