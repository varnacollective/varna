import type { EmailSender, OutboxEmail, OutboxStore, SendResult } from "./types";

/**
 * The worker: sends queued emails one at a time, spaced to the per-minute
 * rate, until the queue is empty, the daily limit is reached or its time is
 * up. Only one worker runs at a time (a lease in the database), so two
 * requests, tabs or servers can never send the same email twice or go over
 * the rate.
 */

/** Tries per email before it is marked failed. */
export const MAX_ATTEMPTS = 3;
/** Wait before the 2nd and 3rd try. */
export const RETRY_DELAYS_MS = [60_000, 5 * 60_000] as const;
/** After a "halt" (login or sending limit problem), wait this long. */
export const HALT_DELAY_MS = 15 * 60_000;
/** An email claimed longer ago than this was cut off mid-send: needs check. */
export const STALE_SECONDS = 5 * 60;
/** Lease length; renewed when a third of it has passed. */
export const LEASE_SECONDS = 2 * 60;
const RENEW_AFTER_MS = (LEASE_SECONDS * 1000) / 3;
/** With an empty queue, keep checking this long (more may be on the way). */
export const IDLE_STOP_MS = 10_000;
const IDLE_POLL_MS = 2_000;

export type StopReason = "empty" | "daily_limit" | "waiting" | "time" | "busy" | "lease_lost" | "halt";

export interface RunSummary {
  sent: number;
  retrying: number;
  failed: number;
  needsCheck: number;
  stoppedBy: StopReason;
}

export interface WorkerOptions {
  store: OutboxStore;
  sender: EmailSender;
  perMinute: number;
  dailyLimit: number;
  /** How long this run may take, in ms. */
  budgetMs: number;
  holder: string;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

const realSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export async function runOutbox(options: WorkerOptions): Promise<RunSummary> {
  const { store, sender, perMinute, dailyLimit, budgetMs, holder } = options;
  const now = options.now ?? Date.now;
  const sleep = options.sleep ?? realSleep;
  const summary: RunSummary = { sent: 0, retrying: 0, failed: 0, needsCheck: 0, stoppedBy: "empty" };
  const gapMs = Math.ceil(60_000 / perMinute);
  const deadline = now() + budgetMs;
  const left = () => deadline - now();

  if (!(await store.lease(holder, LEASE_SECONDS))) {
    return { ...summary, stoppedBy: "busy" };
  }

  let idleSince: number | null = null;
  let leasedAt = now();
  try {
    for (;;) {
      // Leave room for one more send to finish inside the budget.
      if (left() < gapMs) return { ...summary, stoppedBy: "time" };
      if (now() - leasedAt >= RENEW_AFTER_MS) {
        if (!(await store.lease(holder, LEASE_SECONDS))) return { ...summary, stoppedBy: "lease_lost" };
        leasedAt = now();
      }

      const claim = await store.claim(dailyLimit, STALE_SECONDS);

      if (claim.state === "daily_limit") return { ...summary, stoppedBy: "daily_limit" };
      if (claim.state === "empty") {
        idleSince ??= now();
        if (now() - idleSince >= IDLE_STOP_MS) return { ...summary, stoppedBy: "empty" };
        await sleep(IDLE_POLL_MS);
        continue;
      }
      if (claim.state === "waiting") {
        const wait = Math.max(0, Date.parse(claim.next_at) - now());
        if (wait > left() - gapMs) return { ...summary, stoppedBy: "waiting" };
        await sleep(wait);
        continue;
      }

      idleSince = null;
      const startedAt = now();
      const result = await sendSafely(sender, claim.email);
      const outcome = await record(store, claim.email, result, now);
      summary[outcome] += 1;
      if (!result.ok && result.kind === "halt") return { ...summary, stoppedBy: "halt" };
      // Spacing is start to start: time spent sending counts toward the gap.
      const rest = gapMs - (now() - startedAt);
      if (rest > 0) await sleep(rest);
    }
  } finally {
    sender.close();
    await store.release(holder).catch(() => undefined);
  }
}

/** A sender that throws is treated like a send that may have gone out. */
async function sendSafely(sender: EmailSender, email: OutboxEmail): Promise<SendResult> {
  try {
    return await sender.send({ to: email.to_email, subject: email.subject, html: email.html_body, text: email.text_body });
  } catch (error) {
    return { ok: false, kind: "unknown", error: error instanceof Error ? error.message : "The email service failed." };
  }
}

type Outcome = "sent" | "retrying" | "failed" | "needsCheck";

async function record(
  store: OutboxStore,
  email: OutboxEmail,
  result: SendResult,
  now: () => number,
): Promise<Outcome> {
  if (result.ok) {
    await store.markSent(email, result.messageId);
    return "sent";
  }
  switch (result.kind) {
    case "unknown":
      await store.markNeedsCheck(email, result.error);
      return "needsCheck";
    case "halt":
      await store.retryLater(email, new Date(now() + HALT_DELAY_MS), result.error, false);
      return "retrying";
    case "permanent":
      await store.markFailed(email, result.error);
      return "failed";
    case "temporary": {
      if (email.attempts >= MAX_ATTEMPTS) {
        await store.markFailed(email, `Failed ${String(MAX_ATTEMPTS)} times. Last error: ${result.error}`);
        return "failed";
      }
      const delay = RETRY_DELAYS_MS[Math.min(email.attempts, RETRY_DELAYS_MS.length) - 1] ?? RETRY_DELAYS_MS[0];
      await store.retryLater(email, new Date(now() + delay), result.error, true);
      return "retrying";
    }
  }
}
