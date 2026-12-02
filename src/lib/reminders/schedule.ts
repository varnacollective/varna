/**
 * When a supplier gets a reminder. Pure functions, no database.
 *
 * - Reminders go to suppliers whose invite was sent and who haven't
 *   submitted, declined or bounced, until the link closes.
 * - The settings (a hotel's own, else the defaults on the Notifications
 *   page) say how many, over how many days, and the smallest gap. Reminder k
 *   is due k × (window ÷ (count + 1)) after the invite: 6 over 28 days is one
 *   every 4 days (day 4, 8, … 24), and never closer than the gap.
 * - Emails only go out 10:00–17:00 India time, Monday to Saturday; a reminder
 *   due outside those hours waits for the next one.
 * - When the reminder window has passed, or the link has closed, with no
 *   answer, the supplier shows as "No response".
 */

export interface ReminderSettings {
  maxCount: number;
  windowDays: number;
  minGapHours: number;
}

export const DEFAULT_REMINDER_SETTINGS: ReminderSettings = { maxCount: 6, windowDays: 28, minGapHours: 48 };

/** Invitation statuses still waiting for the supplier: sent, or opened but not submitted. */
export const AWAITING = ["sent", "delivered", "accepted"] as const;

export interface ReminderInput {
  status: string;
  /** When the invite email went out; null until it has. */
  sentAt: string | null;
  expiresAt: string | null;
  stoppedAt: string | null;
  /** Reminders queued so far (the highest reminder number). */
  sent: number;
  lastAt: string | null;
}

export interface NextReminder {
  /** 1-based. */
  number: number;
  /** When it is due; it goes out at the first sending hour from then. */
  dueAt: Date;
  /** It's the last one: say so, and when the link closes. */
  last: boolean;
}

export type ReminderView =
  /** Not sent yet, or finished (submitted, declined, bounced): nothing to show. */
  | { state: "none" }
  | { state: "scheduled"; sent: number; max: number; lastAt: string | null; next: NextReminder; sendsAt: Date }
  | { state: "stopped"; sent: number; max: number; lastAt: string | null; stoppedAt: string }
  /** No more reminders to send; still waiting until the window ends or the link closes. */
  | { state: "all_sent"; sent: number; max: number; lastAt: string | null }
  | { state: "no_response"; sent: number; max: number; lastAt: string | null };

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** India Standard Time, UTC+5:30 all year. */
const IST_OFFSET = 5.5 * HOUR;
const OPEN_HOUR = 10;
const CLOSE_HOUR = 17;

/** Settings as stored (any number), made safe to schedule with. */
export function cleanSettings(raw: { [K in keyof ReminderSettings]?: number | null | undefined } | null | undefined): ReminderSettings {
  const whole = (value: number | null | undefined, fallback: number, min: number) =>
    typeof value === "number" && Number.isFinite(value) && value >= min ? Math.floor(value) : fallback;
  return {
    maxCount: whole(raw?.maxCount, DEFAULT_REMINDER_SETTINGS.maxCount, 0),
    windowDays: whole(raw?.windowDays, DEFAULT_REMINDER_SETTINGS.windowDays, 1),
    minGapHours: whole(raw?.minGapHours, DEFAULT_REMINDER_SETTINGS.minGapHours, 0),
  };
}

function time(iso: string | null): number | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  return Number.isNaN(t) ? null : t;
}

/** Whether emails may go out at this moment (India time, Mon–Sat, 10:00–17:00). */
export function isSendingHour(at: Date): boolean {
  const local = new Date(at.getTime() + IST_OFFSET);
  const day = local.getUTCDay();
  const hour = local.getUTCHours();
  return day !== 0 && hour >= OPEN_HOUR && hour < CLOSE_HOUR;
}

/** The first moment at or after `at` when emails may go out. */
export function nextSendingHour(at: Date): Date {
  if (isSendingHour(at)) return at;
  const local = new Date(at.getTime() + IST_OFFSET);
  // Today's opening, or the next day's if we're past closing.
  const open = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), OPEN_HOUR);
  let next = local.getUTCHours() < OPEN_HOUR ? open : open + DAY;
  if (new Date(next).getUTCDay() === 0) next += DAY;
  return new Date(next - IST_OFFSET);
}

const awaiting = (status: string) => (AWAITING as readonly string[]).includes(status);

/** The next reminder, or null when there are no more (whether or not reminders are stopped). */
export function nextReminder(input: ReminderInput, settings: ReminderSettings): NextReminder | null {
  const sentAt = time(input.sentAt);
  if (!awaiting(input.status) || sentAt === null || input.sent >= settings.maxCount) return null;

  const expires = time(input.expiresAt);
  const last = time(input.lastAt);
  const interval = (settings.windowDays * DAY) / (settings.maxCount + 1);
  const gap = settings.minGapHours * HOUR;

  const dueFor = (n: number, after: number | null) =>
    Math.max(sentAt + n * interval, after === null ? -Infinity : after + gap);

  const number = input.sent + 1;
  const dueAt = dueFor(number, last);
  if (expires !== null && dueAt >= expires) return null;

  const following = dueFor(number + 1, dueAt);
  const isLast = number >= settings.maxCount || (expires !== null && following >= expires);
  return { number, dueAt: new Date(dueAt), last: isLast };
}

/** The reminder to queue now, or null. */
export function dueReminder(input: ReminderInput, settings: ReminderSettings, now: Date): NextReminder | null {
  if (input.stoppedAt || !isSendingHour(now)) return null;
  const expires = time(input.expiresAt);
  if (expires !== null && now.getTime() >= expires) return null;
  const next = nextReminder(input, settings);
  return next && next.dueAt.getTime() <= now.getTime() ? next : null;
}

/** What the dashboard shows about an invitation's reminders. */
export function reminderView(input: ReminderInput, settings: ReminderSettings, now: Date): ReminderView {
  const sentAt = time(input.sentAt);
  if (!awaiting(input.status) || sentAt === null) return { state: "none" };
  const base = { sent: input.sent, max: settings.maxCount, lastAt: input.lastAt };
  const expires = time(input.expiresAt);
  const over = now.getTime() >= sentAt + settings.windowDays * DAY || (expires !== null && now.getTime() >= expires);
  if (over) return { state: "no_response", ...base };
  if (input.stoppedAt) return { state: "stopped", ...base, stoppedAt: input.stoppedAt };
  const next = nextReminder(input, settings);
  if (!next) return { state: "all_sent", ...base };
  // An overdue one goes at the next sending hour from now.
  const from = Math.max(next.dueAt.getTime(), now.getTime());
  return { state: "scheduled", ...base, next, sendsAt: nextSendingHour(new Date(from)) };
}

/** A `ReminderView` as JSON, for the dashboard (dates as ISO strings). */
export type ReminderSummary =
  | { state: "none" }
  | { state: "scheduled"; sent: number; max: number; lastAt: string | null; nextNumber: number; nextAt: string; nextIsLast: boolean }
  | { state: "stopped" | "all_sent" | "no_response"; sent: number; max: number; lastAt: string | null };

export function summarise(view: ReminderView): ReminderSummary {
  switch (view.state) {
    case "none":
      return view;
    case "scheduled":
      return {
        state: "scheduled",
        sent: view.sent,
        max: view.max,
        lastAt: view.lastAt,
        nextNumber: view.next.number,
        nextAt: view.sendsAt.toISOString(),
        nextIsLast: view.next.last,
      };
    default:
      return { state: view.state, sent: view.sent, max: view.max, lastAt: view.lastAt };
  }
}
