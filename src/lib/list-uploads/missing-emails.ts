import "server-only";
import { createAdminClient } from "@/utils/supabase/admin";
import { viewOf } from "@/components/ListUpload/labels";
import { NO_HOTEL, NO_HOTEL_NAME } from "./hotels";
import { getHotelSuppliers, listHotels, listUploads } from "./hotel-queries";
import { readReturnedEmails } from "./missing-emails-file";
import { changeSupplier } from "./review";
import { isSendableEmail } from "./review-row";
import type { ReviewSupplier } from "./types";

/** The missing-emails Excel: who goes in it, and taking the filled-in emails back. */

/** A hotel's (or Varna Collective's) suppliers still waiting for an email: not invited, not decided. */
export async function missingEmailSuppliers(hotelId: string): Promise<{ hotel: { id: string; name: string }; suppliers: ReviewSupplier[] } | null> {
  const [hotels, uploads] = await Promise.all([listHotels(), listUploads()]);
  const hotel = hotelId === NO_HOTEL ? { id: NO_HOTEL, name: NO_HOTEL_NAME } : hotels.find((h) => h.id === hotelId);
  if (!hotel) return null;
  const suppliers = await getHotelSuppliers(hotel.id, uploads);
  return { hotel, suppliers: suppliers.filter((s) => viewOf(s) === "missing_contact") };
}

export interface AppliedEmails {
  hotelId: string;
  updated: { id: string; uploadId: string; company: string | null; before: string | null; email: string }[];
  /** Rows not used, with why (row numbers are the Excel's). */
  skipped: { row: number; company: string | null; reason: string }[];
}

export type ApplyResult = { ok: true; applied: AppliedEmails } | { ok: false; error: string };

/**
 * Put the emails from a returned missing-emails Excel on their suppliers.
 * Each goes through the same checks as an email typed on the review page.
 * Only suppliers of the file's hotel that are not invited are changed;
 * with `onlyHotelId`, the file must also be that hotel's.
 */
export async function applyReturnedEmails(bytes: Uint8Array, userId: string, onlyHotelId?: string): Promise<ApplyResult> {
  const file = readReturnedEmails(bytes);
  if (!file) return { ok: false, error: "This isn't a missing-emails Excel from Varna (or its Varna ID column was changed)." };
  // From a hotel's link: only that hotel's file is taken.
  if (onlyHotelId !== undefined && file.hotelId !== onlyHotelId) return { ok: false, error: "This Excel is for another hotel." };

  const ids = [...new Set(file.rows.map((r) => r.id))].filter((id) => /^[0-9a-f-]{36}$/i.test(id));
  const { data, error } = ids.length === 0
    ? { data: [], error: null }
    : await createAdminClient()
        .from("list_upload_suppliers")
        .select("id, upload_id, company_name, email, invitation_id, upload:list_uploads!inner(client_id)")
        .in("id", ids)
        .overrideTypes<
          { id: string; upload_id: string; company_name: string | null; email: string | null; invitation_id: string | null; upload: { client_id: string | null } }[],
          { merge: false }
        >();
  if (error) return { ok: false, error: error.message };
  const found = new Map(data.map((s) => [s.id, s]));
  const wanted = file.hotelId === NO_HOTEL ? null : file.hotelId;

  const applied: AppliedEmails = { hotelId: file.hotelId, updated: [], skipped: [] };
  const seen = new Set<string>();
  for (const row of file.rows) {
    const supplier = found.get(row.id);
    const skip = (reason: string) => applied.skipped.push({ row: row.row, company: supplier?.company_name ?? null, reason });
    if (!supplier || supplier.upload.client_id !== wanted) {
      skip("Not found among this hotel's suppliers.");
      continue;
    }
    if (seen.has(row.id)) {
      skip("The same supplier appears twice in the file.");
      continue;
    }
    seen.add(row.id);
    if (supplier.invitation_id) {
      skip("Already invited.");
      continue;
    }
    const { email } = row;
    if (!isSendableEmail(email)) {
      skip(`"${row.email}" doesn't look like an email.`);
      continue;
    }
    if (supplier.email?.trim().toLowerCase() === row.email.toLowerCase()) {
      skip("Already has this email.");
      continue;
    }
    const result = await changeSupplier(supplier.upload_id, supplier.id, { fields: { email: row.email } }, userId);
    if (!result.ok) {
      skip(result.error);
      continue;
    }
    applied.updated.push({ id: supplier.id, uploadId: supplier.upload_id, company: supplier.company_name, before: supplier.email, email: row.email });
  }
  return { ok: true, applied };
}
