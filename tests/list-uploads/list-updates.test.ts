import { describe, expect, it } from "vitest";
import { compareLists, type Supplier } from "@/lib/list-uploads/list-updates";

// Synthetic data only.
const OLD = "old-list";
const NEW = "new-list";

function s(id: string, upload_id: string, extra: Partial<Supplier> = {}): Supplier {
  return {
    id,
    upload_id,
    company_name: null,
    contact_name: null,
    email: null,
    other_emails: [],
    phone: null,
    city: null,
    state: null,
    category: null,
    invitation_id: null,
    ...extra,
  };
}

const before = [
  s("o1", OLD, { company_name: "Sunrise Linen Co", email: "linen@example.com", phone: "+91 98200 11111" }),
  s("o2", OLD, { company_name: "Coastal Crafts", phone: "+91 98200 33333" }),
  s("o3", OLD, { company_name: "Hill Tea Estates Pvt Ltd", email: "tea@example.com" }),
  s("o4", OLD, { company_name: "Old Mill Foods", email: "mill@example.com" }),
];

describe("comparing an updated list with the hotel's suppliers", () => {
  it("finds the same suppliers by email or name, and only what is new or different", () => {
    const result = compareLists(
      [
        // Same email, phone written differently: unchanged.
        s("n1", NEW, { company_name: "SUNRISE LINEN CO.", email: "Linen@Example.com", phone: "9820011111" }),
        // Same name, the email now filled in: changed.
        s("n2", NEW, { company_name: "Coastal Crafts", email: "crafts@example.com" }),
        // Legal suffix differs: still the same name.
        s("n3", NEW, { company_name: "Hill Tea Estates", email: "tea@example.com", city: "Munnar" }),
        // Not there before.
        s("n4", NEW, { company_name: "Blue Bay Laundry", email: "bay@example.com" }),
      ],
      before,
    );
    expect(result.unchanged.map((m) => [m.fresh.id, m.existing.id])).toEqual([["n1", "o1"]]);
    expect(result.changed.map((m) => [m.fresh.id, m.existing.id, m.changes])).toEqual([
      ["n2", "o2", { email: { from: null, to: "crafts@example.com" } }],
      ["n3", "o3", { city: { from: null, to: "Munnar" } }],
    ]);
    expect(result.added.map((r) => r.id)).toEqual(["n4"]);
    expect(result.previousUploadId).toBe(OLD);
    expect(result.missing.map((r) => r.id)).toEqual(["o4"]);
  });

  it("never takes an empty cell as a deletion", () => {
    const result = compareLists([s("n1", NEW, { company_name: "Sunrise Linen Co", email: "linen@example.com" })], before);
    expect(result.unchanged).toHaveLength(1);
  });

  it("only suggests a similar name; a person confirms", () => {
    const result = compareLists([s("n1", NEW, { company_name: "Coastal Craftz", email: "c@example.com" })], before);
    expect(result.possible.map((m) => [m.fresh.id, m.existing.id, m.sure])).toEqual([["n1", "o2", false]]);
    expect(result.changed).toEqual([]);
  });

  it("matches each saved supplier once", () => {
    const result = compareLists(
      [s("n1", NEW, { company_name: "Coastal Crafts" }), s("n2", NEW, { company_name: "Coastal Crafts" })],
      before,
    );
    expect(result.unchanged.map((m) => m.fresh.id)).toEqual(["n1"]);
    expect(result.added.map((r) => r.id)).toEqual(["n2"]);
  });

  it("on a shared inbox, picks the supplier with the same name", () => {
    const shared = [
      s("o1", OLD, { company_name: "Alpha Traders", email: "office@example.com" }),
      s("o2", OLD, { company_name: "Beta Traders", email: "office@example.com" }),
    ];
    const result = compareLists([s("n1", NEW, { company_name: "Beta Traders", email: "office@example.com", city: "Pune" })], shared);
    expect(result.changed[0]?.existing.id).toBe("o2");
  });
});
