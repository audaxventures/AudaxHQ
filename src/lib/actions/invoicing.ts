"use server";

import { revalidatePath } from "next/cache";
import { markInvoicePaid as markInvoicePaidData } from "@/lib/data/clients";
import { getBusinessToday } from "@/lib/data/businesses";
import { requireOwner } from "@/lib/currentUser";

/** Owner-only, like every other client-billing action — team members never see or change billing. */
export async function markInvoicePaid(clientId: string, invoiceId: string) {
  const user = await requireOwner();
  await markInvoicePaidData(invoiceId, user.businessId, await getBusinessToday(user.businessId));
  revalidatePath("/invoices");
  revalidatePath(`/clients/${clientId}`);
  revalidatePath("/");
}
