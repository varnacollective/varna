import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

// Synthetic data only.

vi.mock("server-only", () => ({}));
const { SupabaseOutboxStore } = await import("@/lib/email-outbox/supabase-store");

function fakeDb() {
  const writes: { table: string; values: Record<string, unknown> }[] = [];
  const from = (table: string) => {
    const builder: Record<string, unknown> = {};
    const record = (values: Record<string, unknown>) => (writes.push({ table, values }), builder);
    builder.update = record;
    builder.insert = record;
    builder.eq = () => builder;
    builder.then = (resolve: (v: unknown) => unknown) => Promise.resolve({ error: null }).then(resolve);
    return builder;
  };
  return { db: { from } as unknown as SupabaseClient, writes };
}

const email = { id: "e1", invitation_id: "inv-1", to_email: "asha@example.com", subject: "s", html_body: "h", text_body: "t", attempts: 1 };

describe("SupabaseOutboxStore.markSent", () => {
  it("the invite marks the invitation sent", async () => {
    const { db, writes } = fakeDb();
    await new SupabaseOutboxStore(db).markSent({ ...email, kind: "invite" }, "m1");
    expect(writes.some((w) => w.table === "partner_invitations" && w.values.status === "sent")).toBe(true);
  });

  it("a reminder leaves the invitation alone, but is kept in its history", async () => {
    const { db, writes } = fakeDb();
    await new SupabaseOutboxStore(db).markSent({ ...email, kind: "reminder" }, "m2");
    expect(writes.some((w) => w.table === "partner_invitations")).toBe(false);
    expect(writes.some((w) => w.table === "invitation_messages")).toBe(true);
  });
});
