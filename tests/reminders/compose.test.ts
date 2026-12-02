import { describe, expect, it } from "vitest";
import { composeReminder, deadlineAhead, progressOf, settingsFor, type ReminderInvitation } from "@/lib/reminders/compose";
import { DEFAULT_REMINDER_SETTINGS } from "@/lib/reminders/schedule";

// Synthetic data only.

const NOW = new Date("2026-12-10T06:00:00Z");

const HOTEL = {
  client_name: "Hotel Lotus",
  assessment_deadline: null,
  reminder_max_count: 6,
  reminder_window_days: 28,
  reminder_min_gap_hours: 48,
};

const invitation = (over: Partial<ReminderInvitation> = {}): ReminderInvitation => ({
  id: "inv-1",
  slug: "asha-weaves-abc",
  status: "sent",
  client_id: "CLT-001",
  enterprise_name: "Asha Weaves",
  contact_person: "Asha",
  contact_email: "asha@example.com",
  invitation_url: "https://app.example.com/invitation/asha-weaves-abc",
  sent_at: "2026-12-02T05:30:00Z",
  expires_at: "2027-01-01T05:30:00Z",
  copy_from: null,
  copy_choice: null,
  reminders_stopped_at: null,
  client: HOTEL,
  ...over,
});

const compose = (over: Partial<ReminderInvitation> = {}, extra: Partial<Parameters<typeof composeReminder>[0]> = {}) =>
  composeReminder({ invitation: invitation(over), last: false, answers: null, docs: [], siteUrl: "https://app.example.com", now: NOW, ...extra });

describe("reminder email", () => {
  it("not started: names the hotel and when it asked, with the same link", () => {
    const email = compose();
    expect(email.subject).toBe("Reminder: Hotel Lotus is waiting for your sustainability assessment");
    expect(email.text).toContain("On 2 December 2026, Hotel Lotus asked Asha Weaves to complete a short sustainability assessment");
    expect(email.text).toContain("Begin your assessment: https://app.example.com/invitation/asha-weaves-abc");
    expect(email.text).toContain("The link is open until 1 January 2027.");
    expect(email.text).toContain('Not a supplier to Hotel Lotus? Open the link and choose "Not a supplier to this hotel?"');
    expect(email.html).toContain("On behalf of Hotel Lotus");
  });

  it("started: says how much is done and lists what's left", () => {
    const email = compose({ status: "accepted" }, { answers: { q1_1_legal_name: "Asha Weaves", q1_3_year_founded: "2001" } });
    expect(email.subject).toBe("Reminder: finish your sustainability assessment for Hotel Lotus");
    expect(email.text).toMatch(/You've answered 2 of \d+ required questions/);
    expect(email.text).toContain("Still to answer:\n- 1.4 District");
    expect(email.text).toMatch(/- and \d+ more/);
    expect(email.text).toContain("Continue your assessment:");
  });

  it("the last one says so and when the link closes", () => {
    const email = compose({}, { last: true });
    expect(email.subject.startsWith("Last reminder:")).toBe(true);
    expect(email.text).toContain("This is the last reminder: the link closes on 1 January 2027.");
  });

  it("gives the hotel's deadline while it's ahead", () => {
    const client = { ...HOTEL, assessment_deadline: "2026-12-20" };
    expect(compose({ client }).text).toContain("Hotel Lotus would like it by 20 December 2026.");
    expect(compose({ client: { ...client, assessment_deadline: "2026-12-01" } }).text).not.toContain("would like it by");
  });

  it("a supplier who can copy an earlier assessment is told it takes minutes", () => {
    const email = compose({ copy_from: "inv-old" });
    expect(email.text).toContain("you can copy your earlier answers and documents");
    expect(email.text).toContain("Open your assessment:");
    expect(compose({ copy_from: "inv-old", copy_choice: "fresh" }).text).not.toContain("copy your earlier answers");
  });

  it("without a hotel, Varna asks; no 'not a supplier' line", () => {
    const email = compose({ client_id: null, client: null });
    expect(email.subject).toBe("Reminder: sustainability assessment for Asha Weaves");
    expect(email.text).toContain("Varna Collective asked Asha Weaves");
    expect(email.text).not.toContain("Not a supplier");
  });

  it("escapes names in the HTML", () => {
    const email = compose({ enterprise_name: "<b>Bad & Co</b>" });
    expect(email.html).not.toContain("<b>Bad");
    expect(email.html).toContain("&lt;b&gt;Bad &amp; Co&lt;/b&gt;");
  });

  it("builds the link from the slug when the invitation has none", () => {
    expect(compose({ invitation_url: null }).text).toContain("https://app.example.com/invitation/asha-weaves-abc");
  });
});

describe("helpers", () => {
  it("progress is null without saved answers", () => {
    expect(progressOf(null, [])).toBeNull();
    const p = progressOf({}, []);
    expect(p?.answered).toBe(0);
    expect(p?.missing.length).toBe(p?.total);
  });

  it("deadline only while ahead, end of day India time", () => {
    expect(deadlineAhead("2026-12-10", NOW)).toBe("2026-12-10");
    expect(deadlineAhead("2026-12-09", NOW)).toBeNull();
    expect(deadlineAhead("soon", NOW)).toBeNull();
    expect(deadlineAhead(null, NOW)).toBeNull();
  });

  it("a hotel's own settings, else the defaults", () => {
    expect(settingsFor(invitation({ client: null }))).toEqual(DEFAULT_REMINDER_SETTINGS);
    const client = { ...HOTEL, reminder_max_count: 3, reminder_window_days: 14 };
    expect(settingsFor(invitation({ client }))).toEqual({ maxCount: 3, windowDays: 14, minGapHours: 48 });
  });
});
