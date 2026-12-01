import { beforeEach, describe, expect, it, vi } from "vitest";

/** Confirm, Cancel and Undo on the chat's action cards. Synthetic data only. */

const LIST = "11111111-1111-4111-8111-111111111111";
const S1 = "22222222-2222-4222-8222-222222222222";
const S2 = "33333333-3333-4333-8333-333333333333";

interface Action {
  id: string;
  session_id: string;
  tool: string;
  status: string;
  summary: string;
  args: unknown;
  undo: unknown;
  result: unknown;
  created_at: string;
}
let stored: Action | null = null;
const settle = vi.fn((id: string, from: string, to: string, result?: unknown) => {
  if (!stored || stored.id !== id || stored.status !== from) return Promise.resolve(null);
  stored = { ...stored, status: to, ...(result === undefined ? {} : { result }) };
  return Promise.resolve({ id, tool: stored.tool, status: to, summary: stored.summary, undoable: false, result: stored.result, created_at: "" });
});
vi.mock("@/lib/chat/store", () => ({
  // Only the owner gets the action back.
  getAction: (userId: string, id: string) => Promise.resolve(userId === "admin-1" && stored?.id === id ? stored : null),
  settleAction: settle,
}));
const inviteSupplier = vi.fn((_list: string, supplierId: string) =>
  Promise.resolve(supplierId === S2 ? { ok: false, status: 409, body: { error: "Already invited." } } : { ok: true, kind: "created", body: {} }),
);
vi.mock("@/lib/list-uploads/invite", () => ({ inviteSupplier }));
const sendQueuedEmails = vi.fn();
vi.mock("@/lib/email-outbox/run", () => ({ sendQueuedEmails }));
const moveUpload = vi.fn(() => Promise.resolve({ ok: true, from: null, to: "CLT-001", moved: true }));
vi.mock("@/lib/list-uploads/move-upload", () => ({ moveUpload }));
const decideMany = vi.fn((_l: string, ids: string[]) => Promise.resolve({ updated: ids, skipped: [] }));
const changeSupplier = vi.fn(() => Promise.resolve({ ok: true }));
vi.mock("@/lib/list-uploads/review", () => ({ decideMany, changeSupplier }));
vi.mock("@/lib/list-uploads/create-hotel", () => ({ removeUnusedHotel: vi.fn(() => Promise.resolve("The hotel already has lists or suppliers, so it can't be removed.")) }));

const { cancelAction, confirmAction, undoAction } = await import("@/lib/chat/actions");

const background = vi.fn((task: () => Promise<unknown>) => void task());
const opts = { origin: "https://app.example.com", background };

function action(extra: Partial<Action>): Action {
  return { id: "a1", session_id: "s1", tool: "send_invitations", status: "proposed", summary: "Send invitations to 2 suppliers", args: {}, undo: null, result: null, created_at: "", ...extra };
}

beforeEach(() => {
  vi.clearAllMocks();
  stored = action({ args: { suppliers: [{ list_id: LIST, supplier_id: S1 }, { list_id: LIST, supplier_id: S2 }] } });
});

describe("confirming a send", () => {
  it("invites each supplier, starts the sender once, and reports what failed", async () => {
    const result = await confirmAction("admin-1", "a1", opts);
    expect(inviteSupplier).toHaveBeenCalledTimes(2);
    expect(inviteSupplier).toHaveBeenCalledWith(LIST, S1, "send", { userId: "admin-1", origin: "https://app.example.com" });
    expect(sendQueuedEmails).toHaveBeenCalledOnce();
    expect(result).toMatchObject({ ok: true, note: expect.stringContaining("1 invitation email is queued") as string });
    expect(result.ok && result.note).toContain("1 could not be invited (Already invited.)");
  });

  it("happens once, however often it is pressed", async () => {
    await confirmAction("admin-1", "a1", opts);
    const again = await confirmAction("admin-1", "a1", opts);
    expect(again).toEqual({ ok: false, status: 409, error: "This was already confirmed or cancelled." });
    expect(inviteSupplier).toHaveBeenCalledTimes(2);
  });

  it("can't be confirmed by someone else", async () => {
    expect(await confirmAction("admin-2", "a1", opts)).toEqual({ ok: false, status: 404, error: "Not found." });
    expect(inviteSupplier).not.toHaveBeenCalled();
  });

  it("sends nothing once cancelled", async () => {
    expect(await cancelAction("admin-1", "a1")).toMatchObject({ ok: true, note: expect.stringContaining("Nothing was sent") as string });
    expect(await confirmAction("admin-1", "a1", opts)).toMatchObject({ ok: false, status: 409 });
    expect(inviteSupplier).not.toHaveBeenCalled();
  });
});

describe("undo", () => {
  it("moves a list back", async () => {
    stored = action({ tool: "move_list", status: "done", undo: { list_id: LIST, hotel_id: "none" } });
    expect(await undoAction("admin-1", "a1")).toMatchObject({ ok: true });
    expect(moveUpload).toHaveBeenCalledWith(LIST, null, "admin-1");
    expect(stored.status).toBe("undone");
  });

  it("puts each decision back as it was", async () => {
    stored = action({
      tool: "set_decision",
      status: "done",
      undo: [
        { list_id: LIST, supplier_id: S1, decision: "pending" },
        { list_id: LIST, supplier_id: S2, decision: "rejected" },
      ],
    });
    await undoAction("admin-1", "a1");
    expect(decideMany).toHaveBeenCalledWith(LIST, [S1], "pending", "admin-1");
    expect(decideMany).toHaveBeenCalledWith(LIST, [S2], "rejected", "admin-1");
  });

  it("puts updated suppliers back and brings the new list's copies back", async () => {
    stored = action({
      tool: "apply_list_updates",
      status: "done",
      undo: {
        updated: [{ list_id: LIST, supplier_id: S1, fields: { email: null } }],
        set_aside: [{ list_id: LIST, supplier_id: S2, decision: "pending" }],
      },
    });
    expect(await undoAction("admin-1", "a1")).toMatchObject({ ok: true });
    expect(changeSupplier).toHaveBeenCalledWith(LIST, S1, { fields: { email: null } }, "admin-1");
    expect(decideMany).toHaveBeenCalledWith(LIST, [S2], "pending", "admin-1");
  });

  it("says why when it can't, and leaves the card as it was", async () => {
    stored = action({ tool: "create_hotel", status: "done", undo: { hotel_id: "CLT-009" } });
    expect(await undoAction("admin-1", "a1")).toEqual({ ok: false, status: 409, error: "The hotel already has lists or suppliers, so it can't be removed." });
    expect(stored.status).toBe("done");
  });

  it("isn't offered for sends", async () => {
    stored = action({ status: "done", undo: null });
    expect(await undoAction("admin-1", "a1")).toEqual({ ok: false, status: 409, error: "This can't be undone." });
  });
});
