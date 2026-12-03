import "server-only";
import { z } from "zod/v4";
import { defineTool, ToolError, type ChatTool } from "@/agents/chat/tools";
import { invitationStatus } from "@/lib/invitations/status";
import { outboxLimits } from "@/lib/email-outbox/config";
import { outboxProgress } from "@/lib/email-outbox/status";
import { hotelHref, NO_HOTEL, NO_HOTEL_NAME, summariseHotels, type HotelRow, type UploadRow } from "@/lib/list-uploads/hotels";
import { getHotelSuppliers, listCategories, listHotels, listUploads } from "@/lib/list-uploads/hotel-queries";
import { getReviewSuppliers, getUpload } from "@/lib/list-uploads/queries";
import { missingEmailSuppliers } from "@/lib/list-uploads/missing-emails";
import { compareUpload } from "@/lib/list-uploads/update-from-list";
import type { ReviewSupplier } from "@/lib/list-uploads/types";
import { viewInfo, viewOf, VIEWS, type View } from "@/components/ListUpload/labels";
import { createAdminClient } from "@/utils/supabase/admin";
import { listLink, MAX_ROWS, type ChatContext } from "./context";

/** Tools that look things up. None of them changes anything. */

const HotelId = z.string().trim().min(1).max(64).describe(`A hotel code such as CLT-001, or "${NO_HOTEL}" for Varna Collective.`);
const ListId = z.uuid().describe("A list's id (list_id).");
const SupplierStatus = z.enum(VIEWS.map((v) => v.view) as [View, ...View[]]);

export function counts(c: HotelRow["counts"]) {
  return {
    suppliers: c.total,
    ready: c.ready,
    needs_attention: c.needs_attention,
    missing_email: c.missing_contact,
    approved: c.approved,
    rejected: c.rejected,
    invited: c.invited,
  };
}

/** Hotels and their lists, as the Supplier Lists page sees them. */
export async function hotelsAndLists(): Promise<{ hotels: HotelRow[]; uploads: UploadRow[] }> {
  const [hotels, uploads] = await Promise.all([listHotels(), listUploads()]);
  return { hotels: summariseHotels(hotels, uploads), uploads };
}

export async function requireHotel(hotelId: string): Promise<{ hotel: HotelRow; uploads: UploadRow[] }> {
  const { hotels, uploads } = await hotelsAndLists();
  const hotel = hotels.find((h) => h.id === hotelId);
  if (!hotel) throw new ToolError(`There is no hotel with the code "${hotelId}". Use find_hotels.`);
  return { hotel, uploads };
}

export function supplierLine(s: ReviewSupplier) {
  const view = viewOf(s);
  return {
    supplier_id: s.id,
    list_id: s.upload_id,
    company: s.company_name,
    contact: s.contact_name,
    email: s.email,
    phone: s.phone,
    city: s.city,
    state: s.state,
    category: s.category,
    status: s.invitation_id ? `Invited (${invitationStatus(s.invitation?.status).label})` : viewInfo(view).label,
    reasons: s.issues.filter((i) => i.level === "attention").map((i) => i.message),
    // Submitted an assessment before (any hotel): gets the existing-supplier email and can copy their answers.
    ...(s.on_varna ? { already_on_varna: `yes, last submitted ${s.on_varna.slice(0, 10)}` } : {}),
  };
}

function matches(s: ReviewSupplier, search: string): boolean {
  const q = search.toLowerCase();
  return [s.company_name, s.brand_name, s.contact_name, s.email, ...s.other_emails, s.phone, s.city]
    .some((v) => v?.toLowerCase().includes(q));
}

/** One list's state and counts (also polled by the chat panel while a list is read). */
export async function listSummary(list_id: string) {
  const upload = await getUpload(list_id);
  if (!upload) return null;
  const suppliers = upload.status === "reading" ? [] : await getReviewSuppliers(list_id);
  const byView = Object.fromEntries(VIEWS.map((v) => [v.view, 0])) as Record<View, number>;
  for (const s of suppliers) byView[viewOf(s)] += 1;
  return {
    list_id,
    hotel_id: upload.clientId ?? NO_HOTEL,
    hotel: upload.clientName ?? NO_HOTEL_NAME,
    kind: upload.source === "manual" ? "added by hand" : "uploaded file",
    files: upload.files.map((f) => f.name),
    status: upload.status,
    uploaded_at: upload.createdAt,
    suppliers: suppliers.length,
    ready: byView.ready,
    needs_attention: byView.needs_attention,
    missing_email: byView.missing_contact,
    approved: byView.approved,
    rejected: byView.rejected,
    invited: byView.invited,
    /** Read from the file and already among this hotel's suppliers (same email): maybe an updated version. */
    already_in_hotel: suppliers.filter((s) => s.issues.some((i) => i.code === "in_other_list")).length,
    parts_not_read: upload.failedParts.map((p) => `${p.fileName}, ${p.part}: ${p.message}`),
    error: upload.error,
    link: listLink(list_id),
  };
}

export const readTools: ChatTool<ChatContext>[] = [
  defineTool({
    name: "find_hotels",
    description:
      "Find hotels (clients) by name or code, with how many suppliers each has in each state. Leave query empty to list all. Always includes Varna Collective when it matches.",
    kind: "read",
    input: z.strictObject({ query: z.string().trim().max(100).optional() }),
    run: async ({ query }) => {
      const { hotels } = await hotelsAndLists();
      const words = (query ?? "").toLowerCase().split(/\s+/).filter(Boolean);
      const found = hotels.filter((h) => words.every((w) => `${h.name} ${h.id}`.toLowerCase().includes(w)));
      return {
        total: found.length,
        hotels: found.slice(0, MAX_ROWS).map((h) => ({
          hotel_id: h.id,
          name: h.name,
          lists: h.uploads,
          ...counts(h.counts),
          link: hotelHref(h.id),
        })),
      };
    },
  }),
  defineTool({
    name: "list_lists",
    description: "A hotel's supplier lists (uploaded files and suppliers added by hand), newest first, with counts.",
    kind: "read",
    input: z.strictObject({ hotel_id: HotelId }),
    run: async ({ hotel_id }) => {
      const { hotel, uploads } = await requireHotel(hotel_id);
      const lists = uploads.filter((u) => (u.hotelId ?? NO_HOTEL) === hotel.id);
      return {
        hotel: hotel.name,
        total: lists.length,
        lists: lists.slice(0, MAX_ROWS).map((u) => ({
          list_id: u.id,
          kind: u.source === "manual" ? "added by hand" : "uploaded file",
          files: u.fileNames,
          status: u.status,
          uploaded_at: u.createdAt,
          ...counts(u.counts),
          link: listLink(u.id),
        })),
        link: hotelHref(hotel.id, "lists"),
      };
    },
  }),
  defineTool({
    name: "get_list",
    description: "One list: its hotel, files, reading status (reading, review, done, failed, cancelled), counts and any parts that could not be read.",
    kind: "read",
    input: z.strictObject({ list_id: ListId }),
    run: async ({ list_id }) => {
      const summary = await listSummary(list_id);
      if (!summary) throw new ToolError("There is no list with that id.");
      return summary;
    },
  }),
  defineTool({
    name: "find_suppliers",
    description:
      "Suppliers of a hotel or of one list, optionally by status and/or a search on name, email, phone or city. Returns the total and up to `limit` rows, with the reasons a supplier needs attention.",
    kind: "read",
    input: z
      .strictObject({
        hotel_id: HotelId.optional(),
        list_id: ListId.optional(),
        status: SupplierStatus.optional().describe("ready, needs_attention, missing_contact (missing email), approved, rejected or invited."),
        search: z.string().trim().min(1).max(100).optional(),
        limit: z.int().min(1).max(MAX_ROWS).optional(),
      })
      .refine((a) => a.hotel_id !== undefined || a.list_id !== undefined, "Give hotel_id or list_id."),
    run: async ({ hotel_id, list_id, status, search, limit }) => {
      let suppliers: ReviewSupplier[];
      let link: string;
      if (list_id) {
        suppliers = await getReviewSuppliers(list_id);
        link = listLink(list_id);
      } else {
        const { hotel, uploads } = await requireHotel(hotel_id ?? NO_HOTEL);
        suppliers = await getHotelSuppliers(hotel.id, uploads);
        link = hotelHref(hotel.id);
      }
      const found = suppliers.filter((s) => (!status || viewOf(s) === status) && (!search || matches(s, search)));
      const shown = found.slice(0, limit ?? 20);
      return { total: found.length, shown: shown.length, suppliers: shown.map(supplierLine), link };
    },
  }),
  defineTool({
    name: "get_supplier",
    description: "Everything about one supplier: all fields, every reason, its decision, its invitation, and the cells it was read from.",
    kind: "read",
    input: z.strictObject({ supplier_id: z.uuid() }),
    run: async ({ supplier_id }) => {
      const { data } = await createAdminClient()
        .from("list_upload_suppliers")
        .select("upload_id")
        .eq("id", supplier_id)
        .maybeSingle<{ upload_id: string }>();
      if (!data) throw new ToolError("There is no supplier with that id.");
      const s = (await getReviewSuppliers(data.upload_id)).find((r) => r.id === supplier_id);
      if (!s) throw new ToolError("There is no supplier with that id.");
      return {
        ...supplierLine(s),
        brand: s.brand_name,
        other_emails: s.other_emails,
        other_phones: s.other_phones,
        decision: s.decision,
        all_reasons: s.issues.map((i) => `${i.level === "attention" ? "Needs attention" : "Info"}: ${i.message}`),
        source: {
          file: s.evidence.fileName,
          sheet: s.evidence.sheet,
          row: s.evidence.row,
          page: s.evidence.page,
          cells: s.evidence.cells.slice(0, 40),
        },
        link: listLink(s.upload_id),
      };
    },
  }),
  defineTool({
    name: "invitation_status",
    description:
      "How the invitations of a hotel or a list are doing: invitation statuses (Sent, Accepted, Bounced…) and where their emails are (waiting, sent, failed, needs a check), with today's sending limit.",
    kind: "read",
    input: z
      .strictObject({ hotel_id: HotelId.optional(), list_id: ListId.optional() })
      .refine((a) => a.hotel_id !== undefined || a.list_id !== undefined, "Give hotel_id or list_id."),
    run: async ({ hotel_id, list_id }) => {
      const suppliers = list_id
        ? await getReviewSuppliers(list_id)
        : await requireHotel(hotel_id ?? NO_HOTEL).then(({ hotel, uploads }) => getHotelSuppliers(hotel.id, uploads));
      const invited = suppliers.filter((s) => s.invitation_id);
      const statuses: Record<string, number> = {};
      for (const s of invited) {
        const label = invitationStatus(s.invitation?.status).label;
        statuses[label] = (statuses[label] ?? 0) + 1;
      }
      const ids = invited.flatMap((s) => (s.invitation_id ? [s.invitation_id] : []));
      const emails: Record<string, number> = {};
      const failed: { company: string | null; error: string | null }[] = [];
      const limits = outboxLimits();
      if (ids.length > 0) {
        const progress = await outboxProgress(createAdminClient(), ids, limits);
        const byInvitation = new Map(invited.map((s) => [s.invitation_id, s]));
        for (const e of progress.emails) {
          emails[e.status] = (emails[e.status] ?? 0) + 1;
          if (e.status === "failed" || e.status === "needs_check") {
            failed.push({ company: byInvitation.get(e.invitation_id)?.company_name ?? null, error: e.last_error });
          }
        }
        return {
          invited: invited.length,
          invitation_statuses: statuses,
          emails,
          failed_or_needs_check: failed.slice(0, MAX_ROWS),
          sent_last_24h: progress.usedToday,
          daily_limit: progress.dailyLimit,
        };
      }
      return { invited: 0, invitation_statuses: {}, emails: {}, failed_or_needs_check: [], daily_limit: limits.dailyLimit };
    },
  }),
  defineTool({
    name: "compare_list",
    description:
      "Compare a list with the suppliers its hotel already has (for an updated version of a list the hotel sent before, in any format). Says which suppliers are unchanged, which have new or different values (old → new), which are new, which only look similar (a person confirms), and which from the earlier list are missing.",
    kind: "read",
    input: z.strictObject({ list_id: ListId }),
    run: async ({ list_id }) => {
      const compared = await compareUpload(list_id);
      if (!compared.ok) throw new ToolError(compared.error);
      const { unchanged, changed, possible, added, missing } = compared.comparison;
      const name = (s: { company_name: string | null }) => s.company_name ?? "(no name)";
      return {
        unchanged: unchanged.length,
        changed: changed.length,
        changes: changed.slice(0, 20).map((m) => ({
          company: name(m.existing),
          already_invited: m.existing.invitation_id !== null,
          changes: Object.fromEntries(Object.entries(m.changes).map(([f, c]) => [f, `${c.from ?? "(empty)"} → ${c.to}`])),
        })),
        possible_matches: possible.slice(0, 20).map((m) => ({ in_new_list: name(m.fresh), saved_as: name(m.existing) })),
        new_suppliers: added.length,
        new_names: added.slice(0, 20).map(name),
        missing_from_new_list: missing.length,
        missing_names: missing.slice(0, 20).map(name),
      };
    },
  }),
  defineTool({
    name: "list_categories",
    description: "The product categories a supplier can have.",
    kind: "read",
    input: z.strictObject({}),
    run: async () => ({ categories: await listCategories() }),
  }),
  defineTool({
    name: "missing_emails_excel",
    description:
      "The missing-emails Excel of a hotel: its suppliers with no usable email, to send to the hotel to fill in. Returns how many and a download link.",
    kind: "read",
    input: z.strictObject({ hotel_id: HotelId }),
    run: async ({ hotel_id }) => {
      const found = await missingEmailSuppliers(hotel_id);
      if (!found) throw new ToolError(`There is no hotel with the code "${hotel_id}".`);
      return {
        hotel: found.hotel.name,
        suppliers_missing_email: found.suppliers.length,
        download: found.suppliers.length > 0 ? `/api/superadmin/list-uploads/missing-emails?hotel=${encodeURIComponent(found.hotel.id)}` : null,
        how_it_comes_back: "When the hotel sends the file back with emails filled in, attach it here or use 'Add returned emails' on the hotel's page.",
      };
    },
  }),
];
