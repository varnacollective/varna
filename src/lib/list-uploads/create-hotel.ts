import "server-only";
import { CLIENT_COLUMNS, toClientRecord, type ClientMasterRow, type ClientRecord, type OutreachMode } from "@/lib/clients";
import { createAdminClient } from "@/utils/supabase/admin";

/** Add a hotel to client_master; the database gives it its code (CLT-012, …). */

export interface NewHotel {
  name: string;
  contact_name?: string | null;
  contact_email?: string | null;
  outreach_mode?: OutreachMode;
}

export async function createHotel(input: NewHotel, userId: string): Promise<ClientRecord> {
  const db = createAdminClient();
  const { data, error } = await db
    .from("client_master")
    .insert({
      client_name: input.name.trim(),
      procurement_contact_name: input.contact_name?.trim() || null,
      contact_email: input.contact_email?.trim() || null,
      outreach_mode: input.outreach_mode ?? "approve_once",
      account_status: "Active",
    })
    .select(CLIENT_COLUMNS)
    .single<ClientMasterRow>();
  if (error) throw new Error(error.message);

  await db.from("audit_log").insert({
    user_id: userId,
    action: "create_client",
    entity_type: "client",
    entity_id: data.client_id,
    after_state: data,
  });
  return toClientRecord(data);
}

/**
 * Remove a hotel again (undo), only while nothing uses it: no lists, no
 * invitations, no linked suppliers. Returns why not, or null when removed.
 */
export async function removeUnusedHotel(hotelId: string, userId: string): Promise<string | null> {
  const db = createAdminClient();
  for (const table of ["list_uploads", "partner_invitations", "partner_client_supplier_links"]) {
    const { count, error } = await db.from(table).select("client_id", { count: "exact", head: true }).eq("client_id", hotelId);
    if (error) throw new Error(error.message);
    if ((count ?? 0) > 0) return "The hotel already has lists or suppliers, so it can't be removed.";
  }
  const { error } = await db.from("client_master").delete().eq("client_id", hotelId);
  if (error) throw new Error(error.message);
  await db.from("audit_log").insert({
    user_id: userId,
    action: "delete_client",
    entity_type: "client",
    entity_id: hotelId,
    before_state: { client_id: hotelId },
  });
  return null;
}
