import { describe, expect, it } from "vitest";
import {
  cleanSettings,
  DEFAULT_REMINDER_SETTINGS as S,
  dueReminder,
  isSendingHour,
  nextReminder,
  nextSendingHour,
  reminderView,
  summarise,
  type ReminderInput,
} from "@/lib/reminders/schedule";

const DAY = 86_400_000;
// Wednesday 2 Dec 2026, 11:00 India time.
const SENT = Date.parse("2026-12-02T05:30:00Z");
const at = (days: number, extraMs = 0) => new Date(SENT + days * DAY + extraMs);
const iso = (days: number) => at(days).toISOString();

const input = (over: Partial<ReminderInput> = {}): ReminderInput => ({
  status: "sent",
  sentAt: iso(0),
  expiresAt: iso(30),
  stoppedAt: null,
  sent: 0,
  lastAt: null,
  ...over,
});

describe("nextReminder", () => {
  it("spreads 6 reminders over 28 days: one every 4 days, the 6th is the last", () => {
    let state = input();
    const days: number[] = [];
    for (;;) {
      const next = nextReminder(state, S);
      if (!next) break;
      days.push((next.dueAt.getTime() - SENT) / DAY);
      expect(next.last).toBe(next.number === 6);
      state = { ...state, sent: next.number, lastAt: next.dueAt.toISOString() };
    }
    expect(days).toEqual([4, 8, 12, 16, 20, 24]);
  });

  it("keeps the smallest gap after a late reminder", () => {
    const next = nextReminder(input({ sent: 1, lastAt: iso(7) }), S);
    expect(next?.dueAt.getTime()).toBe(at(9).getTime()); // 7 + 48 h, not day 8
  });

  it("stops at the link's expiry, and marks the one before it as the last", () => {
    const short = input({ expiresAt: iso(10) });
    expect(nextReminder(short, S)).toMatchObject({ number: 1, last: false });
    expect(nextReminder({ ...short, sent: 1, lastAt: iso(4) }, S)).toMatchObject({ number: 2, last: true });
    expect(nextReminder({ ...short, sent: 2, lastAt: iso(8) }, S)).toBeNull();
  });

  it("sends none before the invite went out, after an answer, or once all are sent", () => {
    expect(nextReminder(input({ sentAt: null }), S)).toBeNull();
    for (const status of ["pending", "submitted", "registration_completed", "declined", "bounced", "expired"]) {
      expect(nextReminder(input({ status }), S)).toBeNull();
    }
    expect(nextReminder(input({ sent: 6, lastAt: iso(24) }), S)).toBeNull();
    expect(nextReminder(input(), { ...S, maxCount: 0 })).toBeNull();
  });

  it("reminds suppliers who opened the link but haven't submitted", () => {
    expect(nextReminder(input({ status: "accepted" }), S)?.number).toBe(1);
  });
});

describe("sending hours (India time, Mon–Sat, 10:00–17:00)", () => {
  it("opens at 10:00 and closes at 17:00", () => {
    expect(isSendingHour(new Date("2026-12-02T04:30:00Z"))).toBe(true); // 10:00
    expect(isSendingHour(new Date("2026-12-02T04:29:59Z"))).toBe(false); // 09:59
    expect(isSendingHour(new Date("2026-12-02T11:29:59Z"))).toBe(true); // 16:59
    expect(isSendingHour(new Date("2026-12-02T11:30:00Z"))).toBe(false); // 17:00
  });

  it("sends on Saturday, never on Sunday", () => {
    expect(isSendingHour(new Date("2026-12-05T06:00:00Z"))).toBe(true);
    expect(isSendingHour(new Date("2026-12-06T06:00:00Z"))).toBe(false);
  });

  it("moves a time outside the hours to the next opening", () => {
    expect(nextSendingHour(new Date("2026-12-02T02:30:00Z")).toISOString()).toBe("2026-12-02T04:30:00.000Z"); // 08:00 → 10:00
    expect(nextSendingHour(new Date("2026-12-02T13:00:00Z")).toISOString()).toBe("2026-12-03T04:30:00.000Z"); // evening → next day
    expect(nextSendingHour(new Date("2026-12-05T12:30:00Z")).toISOString()).toBe("2026-12-07T04:30:00.000Z"); // Sat evening → Mon
    expect(nextSendingHour(new Date("2026-12-06T20:00:00Z")).toISOString()).toBe("2026-12-07T04:30:00.000Z"); // Mon 01:30 → Mon 10:00
    const open = new Date("2026-12-02T06:00:00Z");
    expect(nextSendingHour(open)).toBe(open);
  });
});

describe("dueReminder", () => {
  it("is due once its day has come, during sending hours", () => {
    expect(dueReminder(input(), S, at(3))).toBeNull(); // Saturday, day 3
    expect(dueReminder(input(), S, at(5))).toMatchObject({ number: 1 }); // Monday
  });

  it("waits outside sending hours", () => {
    // Day 4 is Sunday 6 Dec; Monday 09:59 is still closed.
    expect(dueReminder(input(), S, at(4))).toBeNull();
    expect(dueReminder(input(), S, new Date("2026-12-07T04:29:00Z"))).toBeNull();
    expect(dueReminder(input(), S, new Date("2026-12-07T04:30:00Z"))).toMatchObject({ number: 1 });
  });

  it("sends nothing once stopped or after the link closed", () => {
    expect(dueReminder(input({ stoppedAt: iso(1) }), S, at(5))).toBeNull();
    expect(dueReminder(input({ expiresAt: iso(4.5) }), S, at(5))).toBeNull();
  });

  it("catches up one at a time, keeping the gap", () => {
    // Invited 20 days ago, nothing sent yet: one now, the next after 48 hours.
    const now = new Date("2026-12-22T06:00:00Z");
    const old = input({ sentAt: new Date(now.getTime() - 20 * DAY).toISOString(), expiresAt: new Date(now.getTime() + 10 * DAY).toISOString() });
    expect(dueReminder(old, S, now)).toMatchObject({ number: 1 });
    const after = { ...old, sent: 1, lastAt: now.toISOString() };
    expect(dueReminder(after, S, new Date(now.getTime() + DAY))).toBeNull();
    expect(dueReminder(after, S, new Date(now.getTime() + 2 * DAY))).toMatchObject({ number: 2 });
  });
});

describe("reminderView", () => {
  it("shows the next reminder at its sending time", () => {
    const view = summarise(reminderView(input(), S, at(1)));
    // Day 4 is Sunday: it goes on Monday at 10:00.
    expect(view).toMatchObject({ state: "scheduled", sent: 0, max: 6, nextNumber: 1, nextAt: "2026-12-07T04:30:00.000Z", nextIsLast: false });
  });

  it("an overdue reminder shows the next sending hour from now, not its past date", () => {
    const view = summarise(reminderView(input(), S, new Date("2026-12-08T14:00:00Z"))); // Tue 19:30, day 6
    expect(view).toMatchObject({ state: "scheduled", nextNumber: 1, nextAt: "2026-12-09T04:30:00.000Z" });
  });

  it("stopped, all sent, then no response once the window has passed", () => {
    expect(reminderView(input({ stoppedAt: iso(2) }), S, at(3)).state).toBe("stopped");
    expect(reminderView(input({ sent: 6, lastAt: iso(24) }), S, at(25)).state).toBe("all_sent");
    expect(reminderView(input({ sent: 6, lastAt: iso(24) }), S, at(28)).state).toBe("no_response");
    expect(reminderView(input({ expiresAt: iso(10), sent: 2, lastAt: iso(8) }), S, at(10)).state).toBe("no_response");
  });

  it("shows nothing for unsent or finished invitations", () => {
    expect(reminderView(input({ status: "pending", sentAt: null }), S, at(1)).state).toBe("none");
    expect(reminderView(input({ status: "submitted" }), S, at(40)).state).toBe("none");
  });
});

describe("cleanSettings", () => {
  it("falls back to the defaults for missing or impossible values", () => {
    expect(cleanSettings(null)).toEqual(S);
    expect(cleanSettings({ maxCount: -1, windowDays: 0, minGapHours: Number.NaN })).toEqual(S);
    expect(cleanSettings({ maxCount: 3.7, windowDays: 14, minGapHours: 24 })).toEqual({ maxCount: 3, windowDays: 14, minGapHours: 24 });
  });
});
