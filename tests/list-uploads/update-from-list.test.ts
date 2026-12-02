import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReviewSupplier } from "@/lib/list-uploads/types";
import { evidence } from "./fixtures";

/** Applying an updated list, with the database faked. Synthetic data only. */

const NEW = "11111111-1111-4111-8111-111111111111";
const OLD = "22222222-2222-4222-8222-222222222222";

function row(id: string, upload_id: string, extra: Partial<ReviewSupplier> = {}): ReviewSupplier {
  return {
    id, upload_id, file_id: null, position: 1, company_name: null, brand_name: null, contact_name: null, email: null,
    other_emails: [], phone: null, other_phones: [], city: null, state: null, category: null, check_status: "ready",
    issues: [], evidence: evidence(), decision: "pending", duplicate_of: null, invitation_id: null, on_varna: null, invitation: null, ...extra,
  };
}

let fresh: ReviewSupplier[] = [];
let saved: ReviewSupplier[] = [];
vi.mock("@/lib/list-uploads/queries", () => ({
  getUpload: () => Promise.resolve({ id: NEW, clientId: "CLT-001", status: "review" }),
  getReviewSuppliers: () => Promise.resolve(fresh),
}));
vi.mock("@/lib/list-uploads/hotel-queries", () => ({
  listUploads: () => Promise.resolve([]),
  getHotelSuppliers: () => Promise.resolve([...saved, ...fresh]),
}));
const changeSupplier = vi.fn(() => Promise.resolve({ ok: true }));
const decideMany = vi.fn((_l: string, ids: string[]) => Promise.resolve({ updated: ids, skipped: [] }));
vi.mock("@/lib/list-uploads/review", () => ({ changeSupplier, decideMany }));

const { applyUpdates } = await import("@/lib/list-uploads/update-from-list");

beforeEach(() => {
  vi.clearAllMocks();
  saved = [
    row("o1", OLD, { company_name: "Coastal Crafts" }),
    row("o2", OLD, { company_name: "Hill Tea", email: "tea@example.com", invitation_id: "inv-1" }),
    row("o3", OLD, { company_name: "Sunrise Linen", email: "linen@example.com" }),
  ];
  fresh = [
    row("n1", NEW, { company_name: "Coastal Crafts", email: "crafts@example.com" }),
    row("n2", NEW, { company_name: "Hill Tea", email: "tea@example.com", city: "Munnar" }),
    row("n3", NEW, { company_name: "Sunrise Linnen", email: "new@example.com" }),
    row("n4", NEW, { company_name: "Blue Bay Laundry", email: "bay@example.com" }),
  ];
});

describe("applying an updated list", () => {
  it("updates saved suppliers, skips invited ones, sets copies aside and keeps new suppliers", async () => {
    const result = await applyUpdates(NEW, "admin-1", false);
    expect(changeSupplier).toHaveBeenCalledExactlyOnceWith(OLD, "o1", { fields: { email: "crafts@example.com" } }, "admin-1");
    expect(result).toMatchObject({
      ok: true,
      applied: {
        updated: [{ supplierId: "o1", before: { email: null } }],
        setAside: [{ supplierId: "n1", decision: "pending" }],
        skipped: [{ company: "Hill Tea" }],
      },
    });
    // The similar name (n3) and the new supplier (n4) are left alone.
    expect(decideMany).toHaveBeenCalledWith(NEW, ["n1"], "rejected", "admin-1");
  });

  it("includes similar names only when the user confirmed them", async () => {
    await applyUpdates(NEW, "admin-1", true);
    expect(changeSupplier).toHaveBeenCalledWith(OLD, "o3", { fields: { company_name: "Sunrise Linnen", email: "new@example.com" } }, "admin-1");
    expect(decideMany).toHaveBeenCalledWith(NEW, ["n1", "n3"], "rejected", "admin-1");
  });
});
