import { describe, expect, it } from "vitest";
import { sendingSummary, type EmailStatus, type Progress } from "@/components/ListUpload/sending-summary";

const queued = [{ invitationId: "a" }, { invitationId: "b" }, { invitationId: "c" }];
const progress = (statuses: EmailStatus[], extra: Partial<Progress> = {}): Progress => ({
  emails: statuses.map((status, i) => ({ invitation_id: ["a", "b", "c"][i] ?? "x", status, last_error: status === "failed" ? "550 no such user" : null })),
  usedToday: 0,
  dailyLimit: 400,
  perMinute: 30,
  ...extra,
});

describe("sendingSummary", () => {
  it("says it is starting before the first progress arrives", () => {
    expect(sendingSummary(queued, null)).toMatchObject({ done: false, message: "3 emails queued. Starting…" });
  });

  it("shows sent so far and time left", () => {
    expect(sendingSummary(queued, progress(["sent", "queued", "sending"]))).toMatchObject({
      sent: 1,
      waiting: 2,
      done: false,
      message: "1 of 3 sent. About 1 minute left.",
    });
  });

  it("explains the daily limit instead of a time", () => {
    const s = sendingSummary(queued, progress(["sent", "queued", "queued"], { usedToday: 400 }));
    expect(s.message).toContain("Today's limit of 400 emails is reached");
    expect(s.done).toBe(false);
  });

  it("is done when every email is sent, failed or needs a check", () => {
    const s = sendingSummary(queued, progress(["sent", "failed", "needs_check"]));
    expect(s).toMatchObject({ done: true, sent: 1, waiting: 0, message: "Done: 1 of 3 sent." });
    expect(s.failed.map((e) => e.invitation_id)).toEqual(["b"]);
    expect(s.needsCheck.map((e) => e.invitation_id)).toEqual(["c"]);
  });

  it("counts an email with no outbox row yet as waiting", () => {
    expect(sendingSummary(queued, progress(["sent"])).waiting).toBe(2);
  });

  it("is done at once when nothing was queued", () => {
    expect(sendingSummary([], null)).toMatchObject({ done: true, message: "Nothing was queued." });
  });
});
