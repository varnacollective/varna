import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

// Synthetic data only.

const latestAssessment = vi.fn();
vi.mock("@/lib/existing-suppliers/lookup", () => ({ latestAssessment }));
vi.mock("server-only", () => ({}));

const { chooseCopy, pendingChoice } = await import("@/lib/existing-suppliers/copy");

interface Op {
  table: string;
  op: "insert" | "update" | "select";
  values?: Record<string, unknown>;
  filters: unknown[][];
}

/** Answers for successive selects of one table. */
class Sequence {
  constructor(public answers: unknown[]) {}
}

/** A fake Supabase client: `reads` answer selects by table; writes are recorded. */
function fakeDb(reads: Record<string, unknown>, opts: { claim?: boolean; failCopy?: string[] } = {}) {
  const ops: Op[] = [];
  const copies: [string, string][] = [];
  const removed: string[] = [];
  const from = (table: string) => {
    const op: Op = { table, op: "select", filters: [] };
    const answer = () => {
      if (op.op === "update" && op.filters.some((f) => f[0] === "is" && f[1] === "copy_choice")) {
        return { data: opts.claim === false ? [] : [{ id: "inv-new" }], error: null };
      }
      if (op.op !== "select") return { data: null, error: null };
      const read = reads[table];
      return { data: (read instanceof Sequence ? read.answers.shift() : read) ?? null, error: null };
    };
    const builder = {
      select: () => builder,
      eq: (...a: unknown[]) => (op.filters.push(["eq", ...a]), builder),
      is: (...a: unknown[]) => (op.filters.push(["is", ...a]), builder),
      order: () => builder,
      limit: () => builder,
      maybeSingle: () => Promise.resolve(answer()),
      overrideTypes: () => Promise.resolve(answer()),
      then: (resolve: (v: unknown) => unknown) => Promise.resolve(answer()).then(resolve),
      insert: (values: Record<string, unknown>) => {
        op.op = "insert";
        op.values = values;
        ops.push(op);
        return builder;
      },
      update: (values: Record<string, unknown>) => {
        op.op = "update";
        op.values = values;
        ops.push(op);
        return builder;
      },
    };
    return builder;
  };
  const storage = {
    from: () => ({
      copy: (a: string, b: string) => {
        copies.push([a, b]);
        return Promise.resolve({ error: opts.failCopy?.includes(a) ? { message: "nope" } : null });
      },
      remove: (paths: string[]) => (removed.push(...paths), Promise.resolve({ error: null })),
    }),
  };
  return { db: { from, storage } as unknown as SupabaseClient, ops, copies, removed };
}

const target = { id: "inv-new", status: "accepted", contact_email: "asha@example.com", copy_from: "inv-old", copy_choice: null };
const doc = (path: string, status = "uploaded") => ({
  question_ref: "q5_1",
  file_path: path,
  file_name: "gst.pdf",
  file_size: 1000,
  mime_type: "application/pdf",
  storage_bucket: "partner-documents",
  file_hash: null,
  status,
});

beforeEach(() => {
  latestAssessment.mockReset().mockResolvedValue({ invitationId: "inv-old", submittedAt: "2026-11-12T10:00:00Z" });
});

describe("pendingChoice", () => {
  it("asks only invitations sent to someone already on Varna, before they choose", async () => {
    const { db } = fakeDb({});
    expect(await pendingChoice(db, target)).toEqual({ invitationId: "inv-old", submittedAt: "2026-11-12T10:00:00Z" });
    expect(latestAssessment).toHaveBeenCalledWith(db, "asha@example.com", "inv-new");
    expect(await pendingChoice(db, { ...target, copy_from: null })).toBeNull();
    expect(await pendingChoice(db, { ...target, copy_choice: "fresh" })).toBeNull();
    expect(await pendingChoice(db, { ...target, status: "submitted" })).toBeNull();
  });
});

describe("chooseCopy", () => {
  it("copies the latest submitted answers and each document into the new invitation's folder", async () => {
    const { db, ops, copies } = fakeDb({
      partner_invitations: target,
      // The submitted answers, then no draft yet.
      partner_form_responses: new Sequence([{ answers: { q1_1_legal_name: "Example Handloom" } }, null]),
      partner_documents: [doc("inv-old/1_a_gst.pdf"), doc("inv-old/2_b_old.pdf", "rejected")],
    });
    const outcome = await chooseCopy(db, "inv-new", "copy", new Date("2026-12-02T12:00:00Z"));
    expect(outcome).toEqual({ ok: true, copied: true, files: 1, failedFiles: 0 });

    const claim = ops.find((o) => o.table === "partner_invitations" && o.op === "update");
    expect(claim?.values).toMatchObject({ copy_choice: "copy" });
    expect(claim?.filters).toContainEqual(["is", "copy_choice", null]);

    const draft = ops.find((o) => o.table === "partner_form_responses" && o.op === "insert");
    expect(draft?.values).toMatchObject({ invitation_id: "inv-new", status: "draft", answers: { q1_1_legal_name: "Example Handloom" } });

    // The rejected document isn't copied; the other goes to the new folder.
    expect(copies).toHaveLength(1);
    expect(copies[0]?.[0]).toBe("inv-old/1_a_gst.pdf");
    expect(copies[0]?.[1]).toMatch(/^inv-new\/\d+_[0-9a-f]{8}_gst\.pdf$/);
    const row = ops.find((o) => o.table === "partner_documents" && o.op === "insert");
    expect(row?.values).toMatchObject({ invitation_id: "inv-new", question_ref: "q5_1", status: "uploaded", file_path: copies[0]?.[1] });
  });

  it("counts a document that couldn't be copied, and keeps the rest", async () => {
    const { db } = fakeDb({
      partner_invitations: target,
      partner_form_responses: { answers: {}, id: "draft-1" },
      partner_documents: [doc("inv-old/1_a_gst.pdf"), doc("inv-old/2_b_esi.pdf")],
    }, { failCopy: ["inv-old/2_b_esi.pdf"] });
    expect(await chooseCopy(db, "inv-new", "copy")).toEqual({ ok: true, copied: true, files: 1, failedFiles: 1 });
  });

  it("starts fresh without copying anything", async () => {
    const { db, ops, copies } = fakeDb({ partner_invitations: target });
    expect(await chooseCopy(db, "inv-new", "fresh")).toEqual({ ok: true, copied: false, files: 0, failedFiles: 0 });
    expect(ops.some((o) => o.table === "partner_form_responses")).toBe(false);
    expect(copies).toEqual([]);
  });

  it("does nothing twice: a choice already made stands", async () => {
    const { db, ops } = fakeDb({ partner_invitations: { ...target, copy_choice: "fresh" } });
    expect(await chooseCopy(db, "inv-new", "copy")).toEqual({ ok: true, copied: false, files: 0, failedFiles: 0 });
    expect(ops).toEqual([]);
  });

  it("copies nothing when another click claimed the choice first", async () => {
    const { db, copies } = fakeDb({ partner_invitations: target, partner_documents: [doc("inv-old/1_a_gst.pdf")] }, { claim: false });
    expect(await chooseCopy(db, "inv-new", "copy")).toEqual({ ok: true, copied: false, files: 0, failedFiles: 0 });
    expect(copies).toEqual([]);
  });

  it("refuses to copy when there's no earlier assessment for this email", async () => {
    latestAssessment.mockResolvedValue(null);
    const { db, ops } = fakeDb({ partner_invitations: target });
    expect(await chooseCopy(db, "inv-new", "copy")).toMatchObject({ ok: false, status: 409 });
    expect(ops).toEqual([]);
  });

  it("lets them choose again when the answers couldn't be copied", async () => {
    const { db, ops } = fakeDb({ partner_invitations: target, partner_form_responses: null });
    expect(await chooseCopy(db, "inv-new", "copy")).toMatchObject({ ok: false, status: 500 });
    const reset = ops.filter((o) => o.table === "partner_invitations" && o.op === "update").at(-1);
    expect(reset?.values).toEqual({ copy_choice: null, copy_decided_at: null });
  });
});
