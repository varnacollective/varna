import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/utils/supabase/admin";
import { markInOtherLists, type CheckedRow } from "./checks";
import { NO_HOTEL_NAME } from "./hotels";
import { checkStatus } from "./review-row";
import type { CheckStatus, Issue } from "./types";

/**
 * Move a list (or a supplier added by hand, which is its own small list) to
 * another hotel, or to Varna Collective. Lists with invited suppliers stay where
 * they are: those invitations already name the hotel. "Already among this
 * hotel's suppliers" is worked out again for both hotels.
 */

export type MoveResult =
  | { ok: true; from: string | null; to: string | null; moved: boolean }
  | { ok: false; status: number; error: string };

interface Row {
  id: string;
  upload_id: string;
  company_name: string | null;
  email: string | null;
  issues: Issue[];
  check_status: CheckStatus;
  duplicate_of: string | null;
  invitation_id: string | null;
}
const ROW_COLUMNS = "id, upload_id, company_name, email, issues, check_status, duplicate_of, invitation_id";

export async function moveUpload(uploadId: string, hotelId: string | null, userId: string): Promise<MoveResult> {
  const db = createAdminClient();
  const { data: upload, error } = await db
    .from("list_uploads")
    .select("id, client_id")
    .eq("id", uploadId)
    .maybeSingle<{ id: string; client_id: string | null }>();
  if (error) return { ok: false, status: 500, error: error.message };
  if (!upload) return { ok: false, status: 404, error: "List not found." };
  const from = upload.client_id;
  if (from === hotelId) return { ok: true, from, to: hotelId, moved: false };

  if (hotelId !== null) {
    const { data: hotel } = await db
      .from("client_master")
      .select("client_id")
      .eq("client_id", hotelId)
      .maybeSingle<{ client_id: string }>();
    if (!hotel) return { ok: false, status: 400, error: "That hotel doesn't exist." };
  }

  const { count: invited, error: countError } = await db
    .from("list_upload_suppliers")
    .select("id", { count: "exact", head: true })
    .eq("upload_id", uploadId)
    .not("invitation_id", "is", null);
  if (countError) return { ok: false, status: 500, error: countError.message };
  if ((invited ?? 0) > 0) {
    return {
      ok: false,
      status: 409,
      error: `Some suppliers on this list are already invited for ${from ?? NO_HOTEL_NAME}, so it can't be moved.`,
    };
  }

  // Only while no one has invited from it in the meantime.
  const { data: moved, error: moveError } = await db
    .from("list_uploads")
    .update({ client_id: hotelId, updated_at: new Date().toISOString() })
    .eq("id", uploadId)
    .select("id")
    .maybeSingle<{ id: string }>();
  if (moveError) return { ok: false, status: 500, error: moveError.message };
  if (!moved) return { ok: false, status: 404, error: "List not found." };

  await recheckMoved(db, uploadId, hotelId);
  await recheckLeftBehind(db, from, uploadId);
  await db.from("audit_log").insert({
    user_id: userId,
    action: "move_list_upload",
    entity_type: "list_upload",
    entity_id: uploadId,
    before_state: { client_id: from },
    after_state: { client_id: hotelId },
  });
  return { ok: true, from, to: hotelId, moved: true };
}

/** The moved list's suppliers, checked against their new hotel's other lists. */
async function recheckMoved(db: SupabaseClient, uploadId: string, hotelId: string | null): Promise<void> {
  const { data, error } = await db
    .from("list_upload_suppliers")
    .select(ROW_COLUMNS)
    .eq("upload_id", uploadId)
    .is("invitation_id", null)
    .overrideTypes<Row[], { merge: false }>();
  if (error) throw new Error(error.message);
  const rows = data.map(withoutOtherList);
  await markInOtherLists(db, rows, { clientId: hotelId, uploadId });
  await saveChanged(db, data, rows);
}

/** Suppliers left in the old hotel that were flagged because of the moved list. */
async function recheckLeftBehind(db: SupabaseClient, hotelId: string | null, movedId: string): Promise<void> {
  const query = db
    .from("list_upload_suppliers")
    .select(`${ROW_COLUMNS}, upload:list_uploads!inner(client_id)`)
    .is("invitation_id", null)
    .neq("upload_id", movedId)
    .contains("issues", [{ code: "in_other_list" }]);
  const { data, error } = await (hotelId === null
    ? query.is("upload.client_id", null)
    : query.eq("upload.client_id", hotelId)
  ).overrideTypes<Row[], { merge: false }>();
  if (error) throw new Error(error.message);

  const rows = data.map(withoutOtherList);
  const byUpload = Map.groupBy(rows, (r) => r.upload_id);
  for (const [uploadId, group] of byUpload) {
    await markInOtherLists(db, group, { clientId: hotelId, uploadId });
  }
  await saveChanged(db, data, rows);
}

/** A row to check again: its "already among this hotel's suppliers" issue taken off. */
type Rechecked = CheckedRow & { id: string; upload_id: string };

function withoutOtherList({ duplicate_of, ...row }: Row): Rechecked {
  const issues = row.issues.filter((i) => i.code !== "in_other_list");
  return { ...row, issues, check_status: checkStatus({ ...row, issues }), ...(duplicate_of ? { duplicate_of } : {}) };
}

async function saveChanged(db: SupabaseClient, before: readonly Row[], after: readonly Rechecked[]): Promise<void> {
  const old = new Map(before.map((r) => [r.id, r]));
  for (const row of after) {
    if (JSON.stringify(old.get(row.id)?.issues) === JSON.stringify(row.issues)) continue;
    const { error } = await db
      .from("list_upload_suppliers")
      .update({ issues: row.issues, check_status: row.check_status, updated_at: new Date().toISOString() })
      .eq("id", row.id)
      .is("invitation_id", null);
    if (error) throw new Error(error.message);
  }
}
