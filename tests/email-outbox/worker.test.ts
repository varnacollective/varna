import { describe, expect, it } from "vitest";
import {
  HALT_DELAY_MS,
  IDLE_STOP_MS,
  MAX_ATTEMPTS,
  RETRY_DELAYS_MS,
  runOutbox,
  type WorkerOptions,
} from "@/lib/email-outbox/worker";
import type { ClaimResult, EmailSender, OutboxEmail, OutboxStore, SendResult } from "@/lib/email-outbox/types";

/** An in-memory outbox that behaves like the database functions. Synthetic data only. */
type Row = OutboxEmail & { status: string; nextAt: number; error: string | null; messageId: string | null };

class FakeStore implements OutboxStore {
  rows: Row[] = [];
  holder: string | null = null;
  released = false;
  sentCount = 0;

  constructor(private readonly clock: { t: number }) {}

  add(n: number): void {
    for (let i = 0; i < n; i++) {
      const id = `e${String(this.rows.length + 1)}`;
      this.rows.push({
        id,
        invitation_id: `inv-${id}`,
        to_email: `${id}@example.com`,
        subject: "Invitation",
        html_body: "<p>Hi</p>",
        text_body: "Hi",
        attempts: 0,
        status: "queued",
        nextAt: this.clock.t,
        error: null,
        messageId: null,
      });
    }
  }

  lease(holder: string): Promise<boolean> {
    if (this.holder !== null && this.holder !== holder) return Promise.resolve(false);
    this.holder = holder;
    return Promise.resolve(true);
  }

  release(holder: string): Promise<void> {
    if (this.holder === holder) this.holder = null;
    this.released = true;
    return Promise.resolve();
  }

  claim(dailyLimit: number): Promise<ClaimResult> {
    if (this.sentCount >= dailyLimit) return Promise.resolve({ state: "daily_limit", next_at: new Date(this.clock.t + 3600_000).toISOString() });
    const queued = this.rows.filter((r) => r.status === "queued");
    const due = queued.filter((r) => r.nextAt <= this.clock.t)[0];
    if (due) {
      due.status = "sending";
      due.attempts += 1;
      const { id, invitation_id, to_email, subject, html_body, text_body, attempts } = due;
      return Promise.resolve({ state: "claimed", email: { id, invitation_id, to_email, subject, html_body, text_body, attempts } });
    }
    if (queued.length === 0) return Promise.resolve({ state: "empty" });
    const next = Math.min(...queued.map((r) => r.nextAt));
    return Promise.resolve({ state: "waiting", next_at: new Date(next).toISOString() });
  }

  private row(email: OutboxEmail): Row {
    const row = this.rows.find((r) => r.id === email.id);
    if (!row) throw new Error("unknown email");
    return row;
  }

  markSent(email: OutboxEmail, messageId: string): Promise<void> {
    Object.assign(this.row(email), { status: "sent", messageId });
    this.sentCount += 1;
    return Promise.resolve();
  }

  retryLater(email: OutboxEmail, at: Date, error: string, countAttempt: boolean): Promise<void> {
    const row = this.row(email);
    Object.assign(row, { status: "queued", nextAt: at.getTime(), error });
    if (!countAttempt) row.attempts -= 1;
    return Promise.resolve();
  }

  markFailed(email: OutboxEmail, error: string): Promise<void> {
    Object.assign(this.row(email), { status: "failed", error });
    return Promise.resolve();
  }

  markNeedsCheck(email: OutboxEmail, error: string): Promise<void> {
    Object.assign(this.row(email), { status: "needs_check", error });
    return Promise.resolve();
  }
}

class FakeSender implements EmailSender {
  sent: string[] = [];
  closed = false;
  constructor(private readonly reply: (to: string, nth: number) => SendResult | Error = () => ({ ok: true, messageId: "m" })) {}
  send(email: { to: string }): Promise<SendResult> {
    this.sent.push(email.to);
    const result = this.reply(email.to, this.sent.length);
    return result instanceof Error ? Promise.reject(result) : Promise.resolve(result);
  }
  close(): void {
    this.closed = true;
  }
}

function setup(reply?: ConstructorParameters<typeof FakeSender>[0], overrides: Partial<WorkerOptions> = {}) {
  const clock = { t: Date.parse("2026-11-30T00:00:00Z") };
  const store = new FakeStore(clock);
  const sender = new FakeSender(reply);
  const sleeps: number[] = [];
  const options: WorkerOptions = {
    store,
    sender,
    perMinute: 30,
    dailyLimit: 400,
    budgetMs: 3600_000,
    holder: "worker-1",
    now: () => clock.t,
    sleep: (ms) => {
      sleeps.push(ms);
      clock.t += ms;
      return Promise.resolve();
    },
    ...overrides,
  };
  return { clock, store, sender, sleeps, run: () => runOutbox(options) };
}

describe("runOutbox", () => {
  it("sends every queued email once, spaced to the per-minute rate, then stops when idle", async () => {
    const { store, sender, sleeps, run } = setup();
    store.add(3);
    const summary = await run();
    expect(summary).toEqual({ sent: 3, retrying: 0, failed: 0, needsCheck: 0, stoppedBy: "empty" });
    expect(sender.sent).toEqual(["e1@example.com", "e2@example.com", "e3@example.com"]);
    expect(sleeps.slice(0, 3)).toEqual([2000, 2000, 2000]);
    expect(store.rows.every((r) => r.status === "sent")).toBe(true);
    expect(sleeps.slice(3).reduce((a, b) => a + b, 0)).toBeGreaterThanOrEqual(IDLE_STOP_MS);
  });

  it("counts the time spent sending toward the gap", async () => {
    const { store, clock, sleeps, run } = setup(() => {
      clock.t += 1500;
      return { ok: true, messageId: "m" };
    });
    store.add(2);
    await run();
    expect(sleeps.slice(0, 2)).toEqual([500, 500]);
  });

  it("picks up emails queued while it is idle", async () => {
    const { store, sender, run } = setup();
    store.add(1);
    const original = store.claim.bind(store);
    let calls = 0;
    store.claim = (limit: number) => {
      calls += 1;
      if (calls === 3) store.add(1);
      return original(limit);
    };
    await run();
    expect(sender.sent).toHaveLength(2);
  });

  it("does nothing while another worker holds the lease", async () => {
    const { store, sender, run } = setup();
    store.add(2);
    store.holder = "someone-else";
    expect((await run()).stoppedBy).toBe("busy");
    expect(sender.sent).toEqual([]);
  });

  it("always closes the connection and gives the lease back, even when the database fails", async () => {
    const { store, sender, run } = setup();
    store.add(1);
    store.claim = () => Promise.reject(new Error("db down"));
    await expect(run()).rejects.toThrow("db down");
    expect(sender.closed).toBe(true);
    expect(store.holder).toBeNull();
  });

  it("retries a temporary failure later, then marks it failed after the last try", async () => {
    const { store, run } = setup(() => ({ ok: false, kind: "temporary", error: "421 try later" }));
    store.add(1);
    const summary = await run();
    const row = store.rows[0];
    expect(row?.status).toBe("failed");
    expect(row?.attempts).toBe(MAX_ATTEMPTS);
    expect(row?.error).toContain("421 try later");
    expect(summary).toMatchObject({ retrying: MAX_ATTEMPTS - 1, failed: 1, sent: 0 });
  });

  it("waits the retry delay before trying again", async () => {
    const { store, clock, run } = setup((_to, nth) => (nth === 1 ? { ok: false, kind: "temporary", error: "busy" } : { ok: true, messageId: "m2" }));
    store.add(1);
    const start = clock.t;
    await run();
    expect(store.rows[0]?.status).toBe("sent");
    expect(clock.t - start).toBeGreaterThanOrEqual(RETRY_DELAYS_MS[0]);
  });

  it("marks a permanent refusal failed at once", async () => {
    const { store, sender, run } = setup(() => ({ ok: false, kind: "permanent", error: "550 no such user" }));
    store.add(1);
    await run();
    expect(sender.sent).toHaveLength(1);
    expect(store.rows[0]).toMatchObject({ status: "failed", error: "550 no such user" });
  });

  it.each([
    ["an unclear result", () => ({ ok: false as const, kind: "unknown" as const, error: "connection lost after DATA" })],
    ["a sender that throws", () => new Error("socket hang up")],
  ])("never re-sends after %s: it needs a check", async (_label, reply) => {
    const { store, sender, run } = setup(reply);
    store.add(1);
    const summary = await run();
    expect(sender.sent).toHaveLength(1);
    expect(store.rows[0]?.status).toBe("needs_check");
    expect(summary.needsCheck).toBe(1);
  });

  it("stops on a login or sending-limit problem and keeps the email's tries", async () => {
    const { store, sender, clock, run } = setup(() => ({ ok: false, kind: "halt", error: "535 bad login" }));
    store.add(3);
    const start = clock.t;
    const summary = await run();
    expect(summary.stoppedBy).toBe("halt");
    expect(sender.sent).toHaveLength(1);
    expect(store.rows[0]).toMatchObject({ status: "queued", attempts: 0, nextAt: start + HALT_DELAY_MS });
    expect(store.rows.slice(1).every((r) => r.status === "queued" && r.attempts === 0)).toBe(true);
  });

  it("stops at the daily limit and leaves the rest queued", async () => {
    const { store, sender, run } = setup(undefined, { dailyLimit: 2 });
    store.add(5);
    expect((await run()).stoppedBy).toBe("daily_limit");
    expect(sender.sent).toHaveLength(2);
    expect(store.rows.filter((r) => r.status === "queued")).toHaveLength(3);
  });

  it("stops when its time is up, leaving the rest for the next run", async () => {
    const { store, sender, run } = setup(undefined, { budgetMs: 5_000 });
    store.add(10);
    expect((await run()).stoppedBy).toBe("time");
    expect(sender.sent.length).toBeLessThan(10);
    expect(store.rows.filter((r) => r.status === "queued").length).toBe(10 - sender.sent.length);
  });

  it("stops if it loses the lease", async () => {
    const { store, sender, clock, run } = setup((_to, nth) => {
      if (nth === 1) {
        store.holder = "someone-else";
        clock.t += 60_000;
      }
      return { ok: true, messageId: "m" };
    });
    store.add(3);
    expect((await run()).stoppedBy).toBe("lease_lost");
    expect(sender.sent).toHaveLength(1);
  });
});
