import "server-only";
import { z } from "zod/v4";
import { sendQueuedEmails } from "@/lib/email-outbox/run";
import { removeUnusedHotel } from "@/lib/list-uploads/create-hotel";
import { hotelCodeOf } from "@/lib/list-uploads/hotels";
import { inviteSupplier } from "@/lib/list-uploads/invite";
import { moveUpload } from "@/lib/list-uploads/move-upload";
import { changeSupplier, decideMany } from "@/lib/list-uploads/review";
import { DECISIONS, EDITABLE_FIELDS } from "@/lib/list-uploads/types";
import { createAdminClient } from "@/utils/supabase/admin";
import { getAction, settleAction, type StoredAction } from "./store";
import type { ChatActionRow } from "./types";

/**
 * What the user does on an action card: Confirm or Cancel a prepared send,
 * or Undo a change. Each returns the updated card and a note for the chat,
 * so the assistant knows what happened.
 */

export type CardResult = { ok: true; action: ChatActionRow; note: string } | { ok: false; status: number; error: string };

const fail = (status: number, error: string): CardResult => ({ ok: false, status, error });

const Invites = z.strictObject({ suppliers: z.array(z.strictObject({ list_id: z.uuid(), supplier_id: z.uuid() })).min(1) });

const WORKER_BUDGET_MS = 280_000;

export async function confirmAction(
  userId: string,
  id: string,
  { origin, background }: { origin: string; background: (task: () => Promise<unknown>) => void },
): Promise<CardResult> {
  const action = await getAction(userId, id);
  if (!action) return fail(404, "Not found.");
  if (action.tool !== "send_invitations") return fail(400, "Nothing to confirm.");
  const args = Invites.safeParse(action.args);
  if (!args.success) return fail(400, "This card can't be confirmed.");
  // Claim it first: a second click finds it no longer "proposed".
  const claimed = await settleAction(id, "proposed", "done");
  if (!claimed) return fail(409, "This was already confirmed or cancelled.");

  let queued = 0;
  const failed: { supplier_id: string; error: string }[] = [];
  for (const s of args.data.suppliers) {
    const outcome = await inviteSupplier(s.list_id, s.supplier_id, "send", { userId, origin });
    if (outcome.ok) queued += 1;
    else failed.push({ supplier_id: s.supplier_id, error: outcome.body.error });
  }
  if (queued > 0) background(() => sendQueuedEmails(WORKER_BUDGET_MS));
  const result = { queued, failed };
  const done = (await settleAction(id, "done", queued > 0 ? "done" : "failed", result)) ?? claimed;
  const reasons = [...new Set(failed.map((f) => f.error))].slice(0, 3).join("; ");
  return {
    ok: true,
    action: done,
    note:
      `The user confirmed "${action.summary}". ${String(queued)} invitation email${queued === 1 ? " is" : "s are"} queued and will go out shortly.` +
      (failed.length > 0 ? ` ${String(failed.length)} could not be invited (${reasons}).` : ""),
  };
}

export async function cancelAction(userId: string, id: string): Promise<CardResult> {
  const action = await getAction(userId, id);
  if (!action) return fail(404, "Not found.");
  const cancelled = await settleAction(id, "proposed", "cancelled");
  if (!cancelled) return fail(409, "This was already confirmed or cancelled.");
  return { ok: true, action: cancelled, note: `The user cancelled "${action.summary}". Nothing was sent.` };
}

export async function undoAction(userId: string, id: string): Promise<CardResult> {
  const action = await getAction(userId, id);
  if (!action) return fail(404, "Not found.");
  if (action.status !== "done" || action.undo === null) return fail(409, "This can't be undone.");
  const problem = await reverse(action, userId);
  if (problem) return fail(409, problem);
  const undone = await settleAction(id, "done", "undone");
  if (!undone) return fail(409, "This was already undone.");
  return { ok: true, action: undone, note: `The user pressed Undo on "${action.summary}": it has been undone.` };
}

const MoveBack = z.strictObject({ list_id: z.uuid(), hotel_id: z.string() });
const HotelUndo = z.strictObject({ hotel_id: z.string() });
const ListUndo = z.strictObject({ list_id: z.uuid() });
const FieldsUndo = z.strictObject({
  list_id: z.uuid(),
  supplier_id: z.uuid(),
  fields: z.partialRecord(z.enum(EDITABLE_FIELDS), z.string().nullable()),
  decision: z.enum(DECISIONS).optional(),
});
const DecisionsUndo = z.array(z.strictObject({ list_id: z.uuid(), supplier_id: z.uuid(), decision: z.enum(DECISIONS) }));
const ListUpdatesUndo = z.strictObject({
  updated: z.array(z.strictObject({ list_id: z.uuid(), supplier_id: z.uuid(), fields: z.partialRecord(z.enum(EDITABLE_FIELDS), z.string().nullable()) })),
  set_aside: z.array(z.strictObject({ list_id: z.uuid(), supplier_id: z.uuid(), decision: z.enum(DECISIONS) })),
});
const EmailsUndo = z.array(z.strictObject({ list_id: z.uuid(), supplier_id: z.uuid(), email: z.string().nullable() }));

/** Put things back. Returns why not, or null when done. */
async function reverse(action: StoredAction, userId: string): Promise<string | null> {
  switch (action.tool) {
    case "create_hotel":
      return removeUnusedHotel(HotelUndo.parse(action.undo).hotel_id, userId);
    case "move_list": {
      const u = MoveBack.parse(action.undo);
      const r = await moveUpload(u.list_id, hotelCodeOf(u.hotel_id), userId);
      return r.ok ? null : r.error;
    }
    case "add_supplier":
      return removeManualList(ListUndo.parse(action.undo).list_id, userId);
    case "update_supplier": {
      const u = FieldsUndo.parse(action.undo);
      const hasFields = Object.keys(u.fields).length > 0;
      const r = await changeSupplier(
        u.list_id,
        u.supplier_id,
        { ...(hasFields ? { fields: u.fields } : {}), ...(u.decision ? { decision: u.decision } : {}) },
        userId,
      );
      return r.ok ? null : r.error;
    }
    case "set_decision": {
      const rows = DecisionsUndo.parse(action.undo);
      const groups = Map.groupBy(rows, (r) => `${r.list_id}|${r.decision}`);
      const skipped: string[] = [];
      for (const group of groups.values()) {
        const first = group[0];
        if (!first) continue;
        const r = await decideMany(first.list_id, group.map((g) => g.supplier_id), first.decision, userId);
        skipped.push(...r.skipped.map((s) => s.reason));
      }
      return skipped.length === 0 ? null : `Undone, except ${String(skipped.length)} (${skipped[0] ?? ""}).`;
    }
    case "apply_list_updates": {
      const u = ListUpdatesUndo.parse(action.undo);
      let failedCount = 0;
      for (const r of u.updated) {
        const result = await changeSupplier(r.list_id, r.supplier_id, { fields: r.fields }, userId);
        if (!result.ok) failedCount += 1;
      }
      for (const group of Map.groupBy(u.set_aside, (r) => `${r.list_id}|${r.decision}`).values()) {
        const first = group[0];
        if (first) await decideMany(first.list_id, group.map((g) => g.supplier_id), first.decision, userId);
      }
      return failedCount === 0 ? null : `Undone, except ${String(failedCount)} supplier${failedCount === 1 ? "" : "s"} invited or changed since.`;
    }
    case "apply_returned_emails": {
      const rows = EmailsUndo.parse(action.undo);
      let failedCount = 0;
      for (const r of rows) {
        const result = await changeSupplier(r.list_id, r.supplier_id, { fields: { email: r.email } }, userId);
        if (!result.ok) failedCount += 1;
      }
      return failedCount === 0 ? null : `Undone, except ${String(failedCount)} supplier${failedCount === 1 ? "" : "s"} invited or changed since.`;
    }
    default:
      return "This can't be undone.";
  }
}

/** Remove a supplier added by hand (its own small list), if it hasn't been invited. */
async function removeManualList(listId: string, userId: string): Promise<string | null> {
  const db = createAdminClient();
  const { count } = await db
    .from("list_upload_suppliers")
    .select("id", { count: "exact", head: true })
    .eq("upload_id", listId)
    .not("invitation_id", "is", null);
  if ((count ?? 0) > 0) return "The supplier is already invited, so it can't be removed.";
  const { error } = await db.from("list_uploads").delete().eq("id", listId).eq("source", "manual");
  if (error) throw new Error(error.message);
  await db.from("audit_log").insert({ user_id: userId, action: "remove_added_supplier", entity_type: "list_upload", entity_id: listId });
  return null;
}
