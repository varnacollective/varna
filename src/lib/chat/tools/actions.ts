import "server-only";
import { z } from "zod/v4";
import { defineTool, ToolError, type ChatTool } from "@/agents/chat/tools";
import { addSupplier } from "@/lib/list-uploads/add-supplier";
import { createHotel } from "@/lib/list-uploads/create-hotel";
import { hotelCodeOf, hotelHref, NO_HOTEL, NO_HOTEL_NAME } from "@/lib/list-uploads/hotels";
import { getHotelSuppliers } from "@/lib/list-uploads/hotel-queries";
import { ManualSupplier } from "@/lib/list-uploads/manual";
import { applyReturnedEmails } from "@/lib/list-uploads/missing-emails";
import { moveUpload } from "@/lib/list-uploads/move-upload";
import { applyUpdates } from "@/lib/list-uploads/update-from-list";
import { getReviewSuppliers, getUpload } from "@/lib/list-uploads/queries";
import { changeSupplier, decideMany, SupplierChange } from "@/lib/list-uploads/review";
import { DECISIONS, EDITABLE_FIELDS, type ReviewSupplier } from "@/lib/list-uploads/types";
import { viewOf, VIEWS, type View } from "@/components/ListUpload/labels";
import { createAdminClient } from "@/utils/supabase/admin";
import { download, listFromAttachments } from "../attachments";
import { addAction, getAttachments } from "../store";
import { hotelsAndLists, requireHotel, supplierLine } from "./read";
import { listLink, MAX_ROWS, type ChatContext } from "./context";

/**
 * Tools that change things. Each records what it did (and what undoing it
 * needs) as a chat action, shown to the user with an Undo button. Sending
 * invitations can't be undone: that tool only prepares the send, and it
 * happens when the user presses Confirm.
 */

const HotelId = z.string().trim().min(1).max(64).describe(`A hotel code such as CLT-001, or "${NO_HOTEL}" for Varna Collective.`);
const ListId = z.uuid();
const MAX_BULK = 1000;

async function record(
  ctx: ChatContext,
  action: { tool: string; summary: string; args: unknown; undo: unknown; result?: unknown; status?: "done" | "proposed" },
) {
  const row = await addAction({ sessionId: ctx.sessionId, userId: ctx.userId, status: action.status ?? "done", ...action });
  ctx.onAction(row);
  return row;
}

const hotelName = (id: string | null, names: Map<string, string>) => (id === null ? NO_HOTEL_NAME : names.get(id) ?? id);

/** The supplier with its list, or a ToolError. */
async function findSupplier(supplierId: string): Promise<ReviewSupplier> {
  const { data } = await createAdminClient()
    .from("list_upload_suppliers")
    .select("upload_id")
    .eq("id", supplierId)
    .maybeSingle<{ upload_id: string }>();
  const supplier = data ? (await getReviewSuppliers(data.upload_id)).find((s) => s.id === supplierId) : undefined;
  if (!supplier) throw new ToolError("There is no supplier with that id.");
  return supplier;
}

/** Suppliers picked by ids, or by a list or hotel (optionally only those in one state). */
const Selection = z
  .strictObject({
    supplier_ids: z.array(z.uuid()).min(1).max(MAX_BULK).optional(),
    list_id: ListId.optional(),
    hotel_id: HotelId.optional(),
    only_status: z.enum(VIEWS.map((v) => v.view) as [View, ...View[]]).optional(),
  })
  .refine((s) => [s.supplier_ids, s.list_id, s.hotel_id].filter((x) => x !== undefined).length === 1, "Give exactly one of supplier_ids, list_id or hotel_id.");
type Selection = z.infer<typeof Selection>;

async function select(selection: Selection): Promise<{ suppliers: ReviewSupplier[]; place: string }> {
  let suppliers: ReviewSupplier[];
  let place: string;
  if (selection.list_id) {
    const upload = await getUpload(selection.list_id);
    if (!upload) throw new ToolError("There is no list with that id.");
    suppliers = await getReviewSuppliers(selection.list_id);
    place = `the list ${upload.files.map((f) => f.name).join(", ") || "added by hand"} (${upload.clientName ?? NO_HOTEL_NAME})`;
  } else if (selection.hotel_id) {
    const { hotel, uploads } = await requireHotel(selection.hotel_id);
    suppliers = await getHotelSuppliers(hotel.id, uploads);
    place = hotel.name;
  } else {
    const ids = new Set(selection.supplier_ids);
    const { data, error } = await createAdminClient()
      .from("list_upload_suppliers")
      .select("upload_id")
      .in("id", [...ids])
      .overrideTypes<{ upload_id: string }[], { merge: false }>();
    if (error) throw new Error(error.message);
    const lists = [...new Set(data.map((d) => d.upload_id))];
    suppliers = (await Promise.all(lists.map((l) => getReviewSuppliers(l)))).flat().filter((s) => ids.has(s.id));
    if (suppliers.length < ids.size) throw new ToolError(`${String(ids.size - suppliers.length)} of those supplier ids don't exist.`);
    place = "the chosen suppliers";
  }
  const status = selection.only_status;
  return { suppliers: status ? suppliers.filter((s) => viewOf(s) === status) : suppliers, place };
}

export const actionTools: ChatTool<ChatContext>[] = [
  defineTool({
    name: "create_hotel",
    description: "Add a hotel (client). It gets a code like CLT-012. Check with find_hotels first that it doesn't exist.",
    kind: "action",
    input: z.strictObject({
      name: z.string().trim().min(1).max(200),
      contact_name: z.string().trim().max(200).optional(),
      contact_email: z.email().max(200).optional(),
    }),
    run: async ({ name, contact_name, contact_email }, ctx) => {
      const { hotels } = await hotelsAndLists();
      const same = hotels.find((h) => h.name.trim().toLowerCase() === name.toLowerCase());
      if (same) throw new ToolError(`A hotel called "${same.name}" already exists (${same.id}).`);
      const hotel = await createHotel({ name, contact_name: contact_name ?? null, contact_email: contact_email ?? null }, ctx.userId);
      const action = await record(ctx, {
        tool: "create_hotel",
        summary: `Created the hotel ${hotel.name} (${hotel.id})`,
        args: { name },
        undo: { hotel_id: hotel.id },
      });
      return { done: true, action_id: action.id, hotel_id: hotel.id, name: hotel.name, link: hotelHref(hotel.id) };
    },
  }),
  defineTool({
    name: "move_list",
    description: "Move a list (or a supplier added by hand) to another hotel or to Varna Collective. Lists with invited suppliers can't be moved.",
    kind: "action",
    input: z.strictObject({ list_id: ListId, hotel_id: HotelId }),
    run: async ({ list_id, hotel_id }, ctx) => {
      const to = hotelCodeOf(hotel_id);
      const result = await moveUpload(list_id, to, ctx.userId);
      if (!result.ok) throw new ToolError(result.error);
      const { hotels } = await hotelsAndLists();
      const names = new Map(hotels.map((h) => [h.id, h.name]));
      if (!result.moved) return { done: true, note: `It is already in ${hotelName(to, names)}.` };
      const action = await record(ctx, {
        tool: "move_list",
        summary: `Moved a list from ${hotelName(result.from, names)} to ${hotelName(result.to, names)}`,
        args: { list_id, hotel_id },
        undo: { list_id, hotel_id: result.from ?? NO_HOTEL },
      });
      return { done: true, action_id: action.id, from: hotelName(result.from, names), to: hotelName(result.to, names), link: listLink(list_id) };
    },
  }),
  defineTool({
    name: "add_supplier",
    description: "Add one supplier by hand for a hotel (or Varna Collective). It gets the same checks as a supplier read from a list, then waits for review.",
    kind: "action",
    input: z.strictObject({
      hotel_id: HotelId,
      company_name: z.string().trim().min(1).max(300),
      brand_name: z.string().trim().max(300).optional(),
      contact_name: z.string().trim().max(300).optional(),
      email: z.string().trim().max(300).optional(),
      phone: z.string().trim().max(300).optional(),
      city: z.string().trim().max(300).optional(),
      state: z.string().trim().max(300).optional(),
      category: z.string().trim().max(300).optional(),
    }),
    run: async ({ hotel_id, ...fields }, ctx) => {
      const clientId = hotelCodeOf(hotel_id);
      if (clientId !== null) await requireHotel(clientId);
      const parsed = ManualSupplier.safeParse({ clientId, ...fields });
      if (!parsed.success) throw new ToolError(parsed.error.issues[0]?.message ?? "Those details don't fit.");
      const { uploadId, supplierId } = await addSupplier(parsed.data, ctx.userId);
      const supplier = (await getReviewSuppliers(uploadId)).find((s) => s.id === supplierId);
      const action = await record(ctx, {
        tool: "add_supplier",
        summary: `Added ${fields.company_name} by hand`,
        args: { hotel_id, company_name: fields.company_name },
        undo: { list_id: uploadId },
      });
      return { done: true, action_id: action.id, ...(supplier ? supplierLine(supplier) : { supplier_id: supplierId }) };
    },
  }),
  defineTool({
    name: "update_supplier",
    description:
      "Change a supplier's fields (company_name, contact_name, email, phone, city, state, category; null clears one) and/or its decision (approved, rejected, pending). Invited suppliers can't be changed. Approving needs a company name and a valid email.",
    kind: "action",
    input: z.strictObject({
      supplier_id: z.uuid(),
      fields: z.partialRecord(z.enum(EDITABLE_FIELDS), z.string().max(300).nullable()).optional(),
      decision: z.enum(DECISIONS).optional(),
    }),
    run: async ({ supplier_id, fields, decision }, ctx) => {
      const change = SupplierChange.safeParse({ ...(fields ? { fields } : {}), ...(decision ? { decision } : {}) });
      if (!change.success) throw new ToolError("Say what to change.");
      const before = await findSupplier(supplier_id);
      const result = await changeSupplier(before.upload_id, supplier_id, change.data, ctx.userId);
      if (!result.ok) throw new ToolError(result.error);
      const changed = Object.keys(fields ?? {}) as (typeof EDITABLE_FIELDS)[number][];
      const what = [...changed.map((f) => f.replace("_", " ")), ...(decision ? [decision === "pending" ? "decision cleared" : decision] : [])];
      const action = await record(ctx, {
        tool: "update_supplier",
        summary: `${before.company_name ?? "Supplier"}: ${what.join(", ")}`,
        args: { supplier_id, fields, decision },
        undo: {
          list_id: before.upload_id,
          supplier_id,
          fields: Object.fromEntries(changed.map((f) => [f, before[f]])),
          decision: decision ? before.decision : undefined,
        },
      });
      return { done: true, action_id: action.id, supplier: supplierLine(result.supplier) };
    },
  }),
  defineTool({
    name: "set_decision",
    description:
      "Approve, reject, or clear the decision (pending) for many suppliers at once: by supplier_ids, or a whole list or hotel, optionally only those in one status (e.g. only_status \"ready\"). Suppliers that can't be approved (no company name or valid email) or are invited are skipped.",
    kind: "action",
    input: z.strictObject({ selection: Selection, decision: z.enum(DECISIONS) }),
    run: async ({ selection, decision }, ctx) => {
      const { suppliers, place } = await select(selection);
      const candidates = suppliers.filter((s) => !s.invitation_id && s.decision !== decision);
      if (candidates.length === 0) throw new ToolError("No suppliers there to change.");
      const previous = new Map(candidates.map((s) => [s.id, s.decision]));
      const updated: string[] = [];
      const skipped: { id: string; reason: string }[] = [];
      for (const [listId, group] of Map.groupBy(candidates, (s) => s.upload_id)) {
        const r = await decideMany(listId, group.map((s) => s.id), decision, ctx.userId);
        updated.push(...r.updated);
        skipped.push(...r.skipped);
      }
      const byList = new Map(candidates.map((s) => [s.id, s.upload_id]));
      const undo = updated.map((id) => ({ list_id: byList.get(id), supplier_id: id, decision: previous.get(id) }));
      const verb = decision === "pending" ? "Cleared the decision of" : decision === "approved" ? "Approved" : "Rejected";
      const action = updated.length === 0 ? null : await record(ctx, {
        tool: "set_decision",
        summary: `${verb} ${String(updated.length)} supplier${updated.length === 1 ? "" : "s"} in ${place}`,
        args: { selection, decision },
        undo,
      });
      const names = new Map(candidates.map((s) => [s.id, s.company_name]));
      return {
        done: updated.length > 0,
        ...(action ? { action_id: action.id } : {}),
        changed: updated.length,
        skipped: skipped.length,
        skipped_examples: skipped.slice(0, 10).map((s) => ({ company: names.get(s.id) ?? null, reason: s.reason })),
      };
    },
  }),
  defineTool({
    name: "read_attached_list",
    description:
      `Read files attached in this chat as a supplier list, for a hotel or "${NO_HOTEL}" (Varna Collective, when the user didn't say which). Reading runs in the background and takes a minute or two; the user sees its progress.`,
    kind: "action",
    input: z.strictObject({ attachment_ids: z.array(z.uuid()).min(1).max(20), hotel_id: HotelId }),
    run: async ({ attachment_ids, hotel_id }, ctx) => {
      const clientId = hotelCodeOf(hotel_id);
      const hotel = clientId === null ? null : (await requireHotel(clientId)).hotel;
      const attachments = await getAttachments(ctx.userId, ctx.sessionId, attachment_ids);
      if (attachments.length < attachment_ids.length) throw new ToolError("Some of those files aren't attached in this chat.");
      if (attachments.some((a) => a.upload_id)) throw new ToolError("Some of those files were already read as a list.");
      const listId = await listFromAttachments(attachments, clientId, ctx.userId, ctx.background);
      const where = hotel?.name ?? NO_HOTEL_NAME;
      const action = await record(ctx, {
        tool: "read_attached_list",
        summary: `Reading ${attachments.map((a) => a.file_name).join(", ")} for ${where}`,
        args: { attachment_ids, hotel_id },
        undo: null,
        result: { list_id: listId },
      });
      return { started: true, action_id: action.id, list_id: listId, hotel: where, link: listLink(listId) };
    },
  }),
  defineTool({
    name: "apply_returned_emails",
    description:
      "Take a missing-emails Excel that came back with emails filled in (attached in this chat) and put each email on its supplier. Rows are matched by Varna ID only.",
    kind: "action",
    input: z.strictObject({ attachment_id: z.uuid() }),
    run: async ({ attachment_id }, ctx) => {
      const [attachment] = await getAttachments(ctx.userId, ctx.sessionId, [attachment_id]);
      if (!attachment) throw new ToolError("That file isn't attached in this chat.");
      const bytes = await download(attachment.storage_path);
      if (!bytes) throw new ToolError("The file could not be found in storage. Attach it again.");
      const result = await applyReturnedEmails(bytes, ctx.userId);
      if (!result.ok) throw new ToolError(result.error);
      const { updated, skipped, hotelId } = result.applied;
      const action = updated.length === 0 ? null : await record(ctx, {
        tool: "apply_returned_emails",
        summary: `Added ${String(updated.length)} returned email${updated.length === 1 ? "" : "s"}`,
        args: { attachment_id },
        undo: updated.map((u) => ({ list_id: u.uploadId, supplier_id: u.id, email: u.before })),
      });
      return {
        done: updated.length > 0,
        ...(action ? { action_id: action.id } : {}),
        updated: updated.length,
        skipped: skipped.slice(0, MAX_ROWS),
        link: hotelHref(hotelId),
      };
    },
  }),
  defineTool({
    name: "apply_list_updates",
    description:
      "After compare_list: put the new or different values from an updated list on the hotel's saved suppliers, and set the list's copies of them aside (rejected) so nobody is invited twice. New suppliers in the list stay for review. Possible matches (similar names) are only included when the user has confirmed them.",
    kind: "action",
    input: z.strictObject({ list_id: ListId, include_possible_matches: z.boolean().optional() }),
    run: async ({ list_id, include_possible_matches }, ctx) => {
      const result = await applyUpdates(list_id, ctx.userId, include_possible_matches ?? false);
      if (!result.ok) throw new ToolError(result.error);
      const { updated, setAside, skipped } = result.applied;
      const action = updated.length + setAside.length === 0 ? null : await record(ctx, {
        tool: "apply_list_updates",
        summary: `Updated ${String(updated.length)} supplier${updated.length === 1 ? "" : "s"} from the new list`,
        args: { list_id, include_possible_matches },
        undo: {
          updated: updated.map((u) => ({ list_id: u.listId, supplier_id: u.supplierId, fields: u.before })),
          set_aside: setAside.map((a) => ({ list_id: a.listId, supplier_id: a.supplierId, decision: a.decision })),
        },
      });
      return {
        done: true,
        ...(action ? { action_id: action.id } : {}),
        updated: updated.length,
        set_aside_copies: setAside.length,
        skipped: skipped.slice(0, MAX_ROWS),
        link: listLink(list_id),
      };
    },
  }),
  defineTool({
    name: "send_invitations",
    description:
      "Prepare invitation emails for approved suppliers that aren't invited yet: by supplier_ids, a list or a hotel. Nothing is sent until the user presses Confirm on the card.",
    kind: "confirm",
    input: z.strictObject({ selection: Selection }),
    run: async ({ selection }, ctx) => {
      const { suppliers, place } = await select({ ...selection, only_status: "approved" });
      if (suppliers.length === 0) throw new ToolError("There are no approved suppliers waiting for an invitation there.");
      // Suppliers already on Varna get the existing-supplier email (decided again when sent).
      const existing = suppliers.filter((s) => s.on_varna).length;
      const action = await record(ctx, {
        tool: "send_invitations",
        status: "proposed",
        summary:
          `Send invitations to ${String(suppliers.length)} supplier${suppliers.length === 1 ? "" : "s"} in ${place}` +
          (existing > 0 ? ` (${String(existing)} already on Varna: existing-supplier email)` : ""),
        args: { suppliers: suppliers.map((s) => ({ list_id: s.upload_id, supplier_id: s.id })) },
        undo: null,
      });
      return {
        waiting_for_confirm: true,
        action_id: action.id,
        suppliers: suppliers.length,
        already_on_varna: existing,
        first: suppliers
          .slice(0, 10)
          .map((s) => `${s.company_name ?? "?"} <${s.email ?? "?"}>${s.on_varna ? " (existing-supplier email)" : ""}`),
      };
    },
  }),
];
