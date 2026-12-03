import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReviewSupplier } from "@/lib/list-uploads/types";
import { evidence } from "../list-uploads/fixtures";

/** The assistant's tools, with the list functions and database faked. Synthetic data only. */

const LIST = "11111111-1111-4111-8111-111111111111";
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

function row(n: number, extra: Partial<ReviewSupplier> = {}): ReviewSupplier {
  return {
    id: id(n),
    upload_id: LIST,
    file_id: null,
    position: n,
    company_name: `Supplier ${String(n)}`,
    brand_name: null,
    contact_name: null,
    email: `s${String(n)}@example.com`,
    other_emails: [],
    phone: null,
    other_phones: [],
    city: null,
    state: null,
    category: null,
    check_status: "ready",
    issues: [],
    evidence: evidence(),
    decision: "pending",
    duplicate_of: null,
    invitation_id: null,
    on_varna: null,
    invitation: null,
    ...extra,
  };
}

let suppliers: ReviewSupplier[] = [];
const upload = { id: LIST, hotelId: "CLT-001", source: "file" as const, status: "review" as const, createdAt: "2026-11-30", fileNames: ["v.xlsx"], counts: { total: 0, ready: 0, needs_attention: 0, missing_contact: 0, approved: 0, rejected: 0, invited: 0 } };

vi.mock("@/lib/list-uploads/hotel-queries", () => ({
  listHotels: () => Promise.resolve([{ id: "CLT-001", name: "Example Inn" }]),
  listUploads: () => Promise.resolve([upload]),
  getHotelSuppliers: () => Promise.resolve(suppliers),
  listCategories: () => Promise.resolve([]),
}));
vi.mock("@/lib/list-uploads/queries", async (original) => ({
  ...(await original<typeof import("@/lib/list-uploads/queries")>()),
  getUpload: () => Promise.resolve({ id: LIST, clientId: "CLT-001", clientName: "Example Inn", files: [{ name: "v.xlsx" }], failedParts: [] }),
  getReviewSuppliers: () => Promise.resolve(suppliers),
}));
const decideMany = vi.fn((_list: string, ids: string[]) => Promise.resolve({ updated: ids, skipped: [] }));
const changeSupplier = vi.fn((_list: string, sid: string) => Promise.resolve({ ok: true, supplier: row(Number(sid.slice(-2))), others: [] }));
vi.mock("@/lib/list-uploads/review", async (original) => ({
  ...(await original<typeof import("@/lib/list-uploads/review")>()),
  decideMany,
  changeSupplier,
}));
const actions: Record<string, unknown>[] = [];
const getAttachments = vi.fn(() => Promise.resolve([] as unknown[]));
vi.mock("@/lib/chat/store", () => ({
  addAction: (a: Record<string, unknown>) => {
    actions.push(a);
    return Promise.resolve({ id: `action-${String(actions.length)}`, ...a, undoable: a.undo !== null, created_at: "" });
  },
  getAttachments,
}));
const listFromAttachments = vi.fn();
vi.mock("@/lib/chat/attachments", () => ({ listFromAttachments, download: vi.fn() }));
const createHotel = vi.fn();
vi.mock("@/lib/list-uploads/create-hotel", () => ({ createHotel }));
const moveUpload = vi.fn(() => Promise.resolve({ ok: true, from: "CLT-001", to: null, moved: true }));
vi.mock("@/lib/list-uploads/move-upload", () => ({ moveUpload }));
const inviteSupplier = vi.fn();
vi.mock("@/lib/list-uploads/invite", () => ({ inviteSupplier }));
vi.mock("@/utils/supabase/admin", () => ({
  createAdminClient: () => {
    const builder = {
      select: () => builder,
      eq: () => builder,
      in: () => Promise.resolve({ data: suppliers.map((s) => ({ upload_id: s.upload_id })), error: null }),
      maybeSingle: () => Promise.resolve({ data: { upload_id: LIST }, error: null }),
    };
    return { from: () => builder };
  },
}));

const { chatTools } = await import("@/lib/chat/tools");

const context = { userId: "admin-1", sessionId: "session-1", origin: "https://app.example.com", background: vi.fn(), onAction: vi.fn() };
const call = (name: string, args: unknown) => {
  const tool = chatTools.find((t) => t.name === name);
  if (!tool) throw new Error(`no tool ${name}`);
  return tool.call(args, context);
};

beforeEach(() => {
  actions.length = 0;
  vi.clearAllMocks();
  suppliers = [
    row(1, { decision: "approved" }),
    row(2, { decision: "approved", invitation_id: id(99) }),
    row(3, { check_status: "ready" }),
    row(4, { check_status: "missing_contact", email: null }),
  ];
});

describe("chat tools", () => {
  it("has a tool for everything the list pages do, each with a JSON schema", () => {
    expect(chatTools.map((t) => t.name).sort()).toEqual(
      [
        "add_supplier", "apply_list_updates", "apply_returned_emails", "compare_list", "create_hotel", "find_hotels", "find_suppliers", "get_list", "get_supplier",
        "invitation_status", "list_categories", "list_lists", "missing_emails_excel", "move_list", "read_attached_list",
        "send_invitations", "set_decision", "update_supplier",
      ].sort(),
    );
    for (const t of chatTools) expect(t.parameters).toMatchObject({ type: "object" });
    expect(chatTools.filter((t) => t.kind === "confirm").map((t) => t.name)).toEqual(["send_invitations"]);
  });

  it("only prepares invitations: approved, not yet invited, and nothing sent", async () => {
    const result = await call("send_invitations", { selection: { hotel_id: "CLT-001" } });
    expect(inviteSupplier).not.toHaveBeenCalled();
    expect(result).toMatchObject({ waiting_for_confirm: true, suppliers: 1 });
    expect(actions[0]).toMatchObject({
      tool: "send_invitations",
      status: "proposed",
      args: { suppliers: [{ list_id: LIST, supplier_id: id(1) }] },
    });
    expect(context.onAction).toHaveBeenCalledOnce();
  });

  it("says so when there is nobody to invite", async () => {
    suppliers = [row(3)];
    await expect(call("send_invitations", { selection: { list_id: LIST } })).rejects.toThrow("no approved suppliers");
  });

  it("approves in bulk by status and remembers each previous decision for Undo", async () => {
    suppliers.push(row(5, { decision: "rejected", check_status: "ready" }));
    const result = await call("set_decision", { selection: { list_id: LIST, only_status: "ready" }, decision: "approved" });
    expect(decideMany).toHaveBeenCalledWith(LIST, [id(3)], "approved", "admin-1");
    expect(result).toMatchObject({ changed: 1 });
    expect(actions[0]?.undo).toEqual([{ list_id: LIST, supplier_id: id(3), decision: "pending" }]);
  });

  it("needs exactly one way of choosing suppliers", async () => {
    await expect(call("set_decision", { selection: { list_id: LIST, hotel_id: "CLT-001" }, decision: "approved" })).rejects.toThrow("exactly one");
    await expect(call("set_decision", { selection: {}, decision: "approved" })).rejects.toThrow("exactly one");
  });

  it("won't create a hotel that already exists", async () => {
    await expect(call("create_hotel", { name: " example inn " })).rejects.toThrow('"Example Inn" already exists (CLT-001)');
    expect(createHotel).not.toHaveBeenCalled();
  });

  it("moves a list to Varna Collective and remembers where it was", async () => {
    await call("move_list", { list_id: LIST, hotel_id: "none" });
    expect(moveUpload).toHaveBeenCalledWith(LIST, null, "admin-1");
    expect(actions[0]).toMatchObject({ undo: { list_id: LIST, hotel_id: "CLT-001" }, summary: "Moved a list from Example Inn to Varna Collective" });
  });

  it("keeps a supplier's old values for Undo", async () => {
    suppliers = [row(4, { email: null, decision: "pending" })];
    await call("update_supplier", { supplier_id: id(4), fields: { email: "new@example.com" }, decision: "approved" });
    expect(actions[0]?.undo).toEqual({ list_id: LIST, supplier_id: id(4), fields: { email: null }, decision: "pending" });
  });

  it("only reads files attached in this chat, once", async () => {
    getAttachments.mockResolvedValueOnce([]);
    await expect(call("read_attached_list", { attachment_ids: [id(7)], hotel_id: "none" })).rejects.toThrow("aren't attached in this chat");
    expect(getAttachments).toHaveBeenCalledWith("admin-1", "session-1", [id(7)]);
    getAttachments.mockResolvedValueOnce([{ id: id(7), upload_id: LIST }]);
    await expect(call("read_attached_list", { attachment_ids: [id(7)], hotel_id: "none" })).rejects.toThrow("already read");
    expect(listFromAttachments).not.toHaveBeenCalled();
  });

  it("refuses an unknown hotel instead of guessing", async () => {
    await expect(call("list_lists", { hotel_id: "CLT-404" })).rejects.toThrow('no hotel with the code "CLT-404"');
  });

  it("caps rows and reports the total", async () => {
    suppliers = Array.from({ length: 80 }, (_, i) => row(i + 1));
    const result = (await call("find_suppliers", { hotel_id: "CLT-001", limit: 50 })) as { total: number; shown: number };
    expect(result).toMatchObject({ total: 80, shown: 50 });
  });
});
