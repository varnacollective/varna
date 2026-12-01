import { beforeEach, describe, expect, it, vi } from "vitest";

/** Moving a list between hotels, against a fake database. Synthetic data only. */

const LIST = "11111111-1111-4111-8111-111111111111";
const writes: { table: string; op: string; values: unknown }[] = [];
let upload: { id: string; client_id: string | null } | null;
let hotelExists = true;
let invited = 0;
let suppliers: Record<string, unknown>[] = [];

function query(table: string) {
  let op = "select";
  const builder = {
    select: (_c?: string, opts?: { head?: boolean }) => {
      if (opts?.head) op = "count";
      return builder;
    },
    update: (values: unknown) => {
      op = "update";
      writes.push({ table, op, values });
      return builder;
    },
    insert: (values: unknown) => {
      writes.push({ table, op: "insert", values });
      return Promise.resolve({ error: null });
    },
    eq: () => builder,
    neq: () => builder,
    is: () => builder,
    in: () => builder,
    not: () => builder,
    contains: () => builder,
    maybeSingle: () => {
      if (table === "client_master") return Promise.resolve({ data: hotelExists ? { client_id: "CLT-002" } : null, error: null });
      return Promise.resolve({ data: upload, error: null });
    },
    overrideTypes: () => Promise.resolve({ data: table === "list_upload_suppliers" ? suppliers : [], error: null }),
    then: (resolve: (v: unknown) => unknown) => resolve(op === "count" ? { count: invited, error: null } : { data: null, error: null }),
  };
  return builder;
}
vi.mock("@/utils/supabase/admin", () => ({ createAdminClient: () => ({ from: query }) }));

const { moveUpload } = await import("@/lib/list-uploads/move-upload");

beforeEach(() => {
  writes.length = 0;
  upload = { id: LIST, client_id: "CLT-001" };
  hotelExists = true;
  invited = 0;
  suppliers = [];
});

describe("moving a list", () => {
  it("moves it, and records who moved it from where to where", async () => {
    expect(await moveUpload(LIST, "CLT-002", "admin-1")).toEqual({ ok: true, from: "CLT-001", to: "CLT-002", moved: true });
    expect(writes).toContainEqual({ table: "list_uploads", op: "update", values: expect.objectContaining({ client_id: "CLT-002" }) as unknown });
    expect(writes).toContainEqual({
      table: "audit_log",
      op: "insert",
      values: expect.objectContaining({ action: "move_list_upload", before_state: { client_id: "CLT-001" }, after_state: { client_id: "CLT-002" } }) as unknown,
    });
  });

  it("does nothing when it is already there", async () => {
    expect(await moveUpload(LIST, "CLT-001", "admin-1")).toMatchObject({ ok: true, moved: false });
    expect(writes).toEqual([]);
  });

  it("refuses a hotel that doesn't exist", async () => {
    hotelExists = false;
    expect(await moveUpload(LIST, "CLT-404", "admin-1")).toEqual({ ok: false, status: 400, error: "That hotel doesn't exist." });
    expect(writes).toEqual([]);
  });

  it("keeps a list with invited suppliers where it is", async () => {
    invited = 2;
    const result = await moveUpload(LIST, null, "admin-1");
    expect(result).toMatchObject({ ok: false, status: 409 });
    expect(writes).toEqual([]);
  });

  it("drops an 'already among this hotel's suppliers' issue that no longer holds", async () => {
    suppliers = [
      {
        id: "s1",
        upload_id: LIST,
        company_name: "Example Handloom",
        email: null,
        issues: [{ code: "in_other_list", level: "attention", message: "x" }],
        check_status: "needs_attention",
        duplicate_of: null,
        invitation_id: null,
      },
    ];
    await moveUpload(LIST, null, "admin-1");
    expect(writes).toContainEqual({
      table: "list_upload_suppliers",
      op: "update",
      values: expect.objectContaining({ issues: [], check_status: "missing_contact" }) as unknown,
    });
  });
});
