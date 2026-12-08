import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { markExistingSuppliers, markInOtherLists, markSameNameOnVarna, type CheckedRow } from "@/lib/list-uploads/checks";

// Synthetic data only.

/** A fake query: records every filter, answers with `rows`. */
function fakeDb(rows: unknown[]) {
  const calls: { table: string; filters: unknown[][] } = { table: "", filters: [] };
  const builder = {
    select: () => builder,
    in: (...a: unknown[]) => (calls.filters.push(["in", ...a]), builder),
    neq: (...a: unknown[]) => (calls.filters.push(["neq", ...a]), builder),
    eq: (...a: unknown[]) => (calls.filters.push(["eq", ...a]), builder),
    is: (...a: unknown[]) => (calls.filters.push(["is", ...a]), builder),
    overrideTypes: () => Promise.resolve({ data: rows, error: null }),
  };
  const db = { from: (table: string) => ((calls.table = table), builder) } as unknown as SupabaseClient;
  return { db, calls };
}

/** A fake that answers each table with its own rows. */
function tablesDb(byTable: Record<string, unknown[]>) {
  const builder = (table: string) => {
    const b = {
      select: () => b,
      in: () => b,
      limit: () => b,
      overrideTypes: () => Promise.resolve({ data: byTable[table] ?? [], error: null }),
    };
    return b;
  };
  return { from: builder } as unknown as SupabaseClient;
}

const row = (email: string | null): CheckedRow => ({ company_name: "Example", email, issues: [], check_status: email ? "ready" : "missing_contact" });

describe("already among this hotel's suppliers", () => {
  it("flags an email already in another list or added by hand for the same hotel", async () => {
    const { db, calls } = fakeDb([{ email: "asha@example.com", place: "vendors.xlsx" }]);
    const rows = [row("Asha@Example.com"), row("other@example.com"), row(null)];
    await markInOtherLists(db, rows, { clientId: "CLT-001", uploadId: "u2" });
    expect(calls.table).toBe("list_upload_suppliers");
    expect(calls.filters).toEqual([
      ["in", "email", ["asha@example.com", "other@example.com"]],
      ["neq", "upload_id", "u2"],
      ["eq", "upload.client_id", "CLT-001"],
    ]);
    expect(rows[0]).toMatchObject({ check_status: "needs_attention", issues: [{ code: "in_other_list", level: "attention" }] });
    expect(rows[0]?.issues[0]?.message).toContain("vendors.xlsx");
    expect(rows[1]?.issues).toEqual([]);
  });

  it("compares Varna Collective only with Varna Collective", async () => {
    const { db, calls } = fakeDb([]);
    await markInOtherLists(db, [row("asha@example.com")], { clientId: null, uploadId: "u2" });
    expect(calls.filters).toContainEqual(["is", "upload.client_id", null]);
  });

  it("says nothing more when the email is already an invited supplier", async () => {
    const rows = [row("asha@example.com")];
    await markExistingSuppliers(tablesDb({ partner_suppliers: [{ id: "s1", contact_email: "asha@example.com" }] }), rows);
    await markInOtherLists(fakeDb([{ email: "asha@example.com", place: "vendors.xlsx" }]).db, rows, { clientId: "CLT-001", uploadId: "u2" });
    expect(rows[0]?.issues.map((i) => i.code)).toEqual(["already_supplier"]);
    expect(rows[0]?.duplicate_of).toBe("s1");
  });

  it("asks nothing when no row has an email", async () => {
    const { db, calls } = fakeDb([]);
    await markInOtherLists(db, [row(null)], { clientId: "CLT-001", uploadId: "u2" });
    expect(calls.table).toBe("");
  });
});

describe("suppliers already on Varna", () => {
  it("doesn't flag an email that has submitted an assessment: it's shown live as Already assessed", async () => {
    const rows = [row("asha@example.com"), row("ravi@example.com")];
    await markExistingSuppliers(
      tablesDb({
        partner_suppliers: [
          { id: "s1", contact_email: "asha@example.com" },
          { id: "s2", contact_email: "ravi@example.com" },
        ],
        partner_invitations: [{ contact_email: "asha@example.com" }],
      }),
      rows,
    );
    expect(rows[0]?.issues).toEqual([]);
    expect(rows[0]?.duplicate_of).toBeUndefined();
    expect(rows[1]?.issues.map((i) => i.code)).toEqual(["already_supplier"]);
  });

  it("warns when the name matches someone on Varna with a different email", async () => {
    const db = tablesDb({ partner_invitations: [{ enterprise_name: "Example Handloom Pvt Ltd", contact_email: "old@example.com" }] });
    const rows = [
      { ...row("new@example.com"), company_name: "EXAMPLE HANDLOOM" },
      { ...row("old@example.com"), company_name: "Example Handloom" },
      { ...row("x@example.com"), company_name: "Other Weavers" },
    ];
    await markSameNameOnVarna(db, rows);
    expect(rows[0]).toMatchObject({ check_status: "needs_attention", issues: [{ code: "same_name_on_varna", level: "attention" }] });
    expect(rows[0]?.issues[0]?.message).toContain("old@example.com");
    // Same email: that's the same supplier, shown as Already assessed instead.
    expect(rows[1]?.issues).toEqual([]);
    expect(rows[2]?.issues).toEqual([]);
  });
});
