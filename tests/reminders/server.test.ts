import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

// Synthetic data only.

vi.mock("server-only", () => ({}));
const { queueDueReminders, reminderViews, setRemindersStopped } = await import("@/lib/reminders/server");

const DAY = 86_400_000;
// Monday 7 Dec 2026, 11:00 India time.
const NOW = new Date("2026-12-07T05:30:00Z");

interface Write {
  table: string;
  op: "insert" | "update";
  values: Record<string, unknown>;
}

/** A fake Supabase client: selects answer from `tables`; writes are recorded. */
function fakeDb(tables: Record<string, unknown>, opts: { duplicate?: boolean } = {}) {
  const writes: Write[] = [];
  const from = (table: string) => {
    let write: Write | null = null;
    const answer = () => {
      if (write?.op === "insert" && table === "email_outbox") {
        return opts.duplicate
          ? { data: null, error: { code: "23505", message: "duplicate" } }
          : { data: { id: `email-${writes.length}` }, error: null };
      }
      if (write?.op === "update") return { data: [{ id: "inv-1" }], error: null };
      if (write) return { data: null, error: null };
      return { data: tables[table] ?? null, error: null };
    };
    const builder: Record<string, unknown> = {};
    for (const name of ["select", "eq", "in", "not", "is", "gt", "order", "limit"]) builder[name] = () => builder;
    builder.maybeSingle = () => Promise.resolve(answer());
    builder.single = () => Promise.resolve(answer());
    builder.overrideTypes = () => Promise.resolve(answer());
    builder.then = (resolve: (v: unknown) => unknown) => Promise.resolve(answer()).then(resolve);
    builder.insert = (values: Record<string, unknown>) => {
      write = { table, op: "insert", values };
      writes.push(write);
      return builder;
    };
    builder.update = (values: Record<string, unknown>) => {
      write = { table, op: "update", values };
      writes.push(write);
      return builder;
    };
    return builder;
  };
  return { db: { from } as unknown as SupabaseClient, writes };
}

const invitation = (over: Record<string, unknown> = {}) => ({
  id: "inv-1",
  slug: "asha-weaves-abc",
  status: "sent",
  client_id: "CLT-001",
  enterprise_name: "Asha Weaves",
  contact_person: "Asha",
  contact_email: "asha@example.com",
  invitation_url: null,
  sent_at: new Date(NOW.getTime() - 5 * DAY).toISOString(),
  expires_at: new Date(NOW.getTime() + 25 * DAY).toISOString(),
  copy_from: null,
  copy_choice: null,
  reminders_stopped_at: null,
  client: { client_name: "Hotel Lotus", assessment_deadline: null, reminder_max_count: 6, reminder_window_days: 28, reminder_min_gap_hours: 48 },
  ...over,
});

const outbox = (writes: Write[]) => writes.filter((w) => w.table === "email_outbox" && w.op === "insert").map((w) => w.values);

describe("queueDueReminders", () => {
  it("queues a due reminder through the outbox, as a numbered reminder", async () => {
    const { db, writes } = fakeDb({ partner_invitations: [invitation()], email_outbox: [] });
    expect(await queueDueReminders(db, NOW, "https://app.example.com")).toEqual({ queued: 1, failed: 0 });
    const [email] = outbox(writes);
    expect(email).toMatchObject({
      invitation_id: "inv-1",
      client_id: "CLT-001",
      to_email: "asha@example.com",
      kind: "reminder",
      reminder_number: 1,
      created_by: "reminders",
    });
    expect(email?.text_body).toContain("https://app.example.com/invitation/asha-weaves-abc");
  });

  it("counts the reminders already queued", async () => {
    const sentAt = new Date(NOW.getTime() - 9 * DAY).toISOString();
    const { db, writes } = fakeDb({
      partner_invitations: [invitation({ sent_at: sentAt })],
      email_outbox: [{ invitation_id: "inv-1", reminder_number: 1, created_at: new Date(NOW.getTime() - 5 * DAY).toISOString() }],
    });
    await queueDueReminders(db, NOW, "https://app.example.com");
    expect(outbox(writes)[0]?.reminder_number).toBe(2);
  });

  it("queues nothing when none is due yet", async () => {
    const { db, writes } = fakeDb({ partner_invitations: [invitation({ sent_at: new Date(NOW.getTime() - DAY).toISOString() })], email_outbox: [] });
    expect(await queueDueReminders(db, NOW, "https://app.example.com")).toEqual({ queued: 0, failed: 0 });
    expect(outbox(writes)).toHaveLength(0);
  });

  it("checks nothing outside sending hours", async () => {
    const { db, writes } = fakeDb({ partner_invitations: [invitation()] });
    const sunday = new Date("2026-12-06T06:00:00Z");
    expect(await queueDueReminders(db, sunday, "https://app.example.com")).toEqual({ queued: 0, failed: 0, closed: true });
    expect(writes).toHaveLength(0);
  });

  it("a reminder another run already queued isn't an error", async () => {
    const { db } = fakeDb({ partner_invitations: [invitation()], email_outbox: [] }, { duplicate: true });
    expect(await queueDueReminders(db, NOW, "https://app.example.com")).toEqual({ queued: 0, failed: 0 });
  });

  it("an opened invitation with saved answers gets the progress version", async () => {
    const { db, writes } = fakeDb({
      partner_invitations: [invitation({ status: "accepted" })],
      email_outbox: [],
      partner_form_responses: { answers: { q1_1_legal_name: "Asha Weaves" } },
      partner_documents: [],
    });
    await queueDueReminders(db, NOW, "https://app.example.com");
    expect(outbox(writes)[0]?.text_body).toMatch(/You've answered 1 of \d+ required questions/);
  });
});

describe("reminderViews and stopping", () => {
  it("reads where each invitation stands", async () => {
    const { db } = fakeDb({ partner_invitations: [invitation()], email_outbox: [] });
    const views = await reminderViews(db, ["inv-1"], NOW);
    expect(views.get("inv-1")).toMatchObject({ state: "scheduled", sent: 0, max: 6 });
  });

  it("stopping records who and when, and is audited", async () => {
    const { db, writes } = fakeDb({});
    expect(await setRemindersStopped(db, "inv-1", true, "user-1")).toEqual({ ok: true });
    expect(writes[0]).toMatchObject({ table: "partner_invitations", op: "update", values: { reminders_stopped_by: "user-1" } });
    expect(writes[1]).toMatchObject({ table: "audit_log", values: { action: "stop_reminders", entity_id: "inv-1" } });
    await setRemindersStopped(db, "inv-1", false, "user-1");
    expect(writes[2]?.values).toEqual({ reminders_stopped_at: null, reminders_stopped_by: null });
  });
});
