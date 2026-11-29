/** What the send window says while the server sends the queued emails. */

export type EmailStatus = "queued" | "sending" | "sent" | "failed" | "needs_check";

export interface EmailProgress {
  invitation_id: string;
  status: EmailStatus;
  last_error: string | null;
}

export interface Progress {
  emails: EmailProgress[];
  /** Sent (or being sent) in the last 24 hours, across everyone. */
  usedToday: number;
  dailyLimit: number;
  perMinute: number;
}

export interface SendingSummary {
  sent: number;
  waiting: number;
  failed: EmailProgress[];
  needsCheck: EmailProgress[];
  done: boolean;
  message: string;
}

const plural = (n: number, one: string, many: string) => `${String(n)} ${n === 1 ? one : many}`;

export function sendingSummary(queued: readonly { invitationId: string }[], progress: Progress | null): SendingSummary {
  const total = queued.length;
  const byId = new Map((progress?.emails ?? []).map((e) => [e.invitation_id, e]));
  const emails = queued.map((q) => byId.get(q.invitationId));
  const sent = emails.filter((e) => e?.status === "sent").length;
  const failed = emails.filter((e): e is EmailProgress => e?.status === "failed");
  const needsCheck = emails.filter((e): e is EmailProgress => e?.status === "needs_check");
  const waiting = total - sent - failed.length - needsCheck.length;
  const base = { sent, waiting, failed, needsCheck };

  if (total === 0) return { ...base, done: true, message: "Nothing was queued." };
  if (progress === null) return { ...base, done: false, message: `${plural(total, "email", "emails")} queued. Starting…` };
  if (waiting === 0) return { ...base, done: true, message: `Done: ${String(sent)} of ${String(total)} sent.` };

  const sentText = `${String(sent)} of ${String(total)} sent.`;
  if (progress.usedToday >= progress.dailyLimit) {
    return {
      ...base,
      done: false,
      message: `${sentText} Today's limit of ${String(progress.dailyLimit)} emails is reached: the other ${String(waiting)} go out automatically as the limit frees up.`,
    };
  }
  const minutes = Math.max(1, Math.ceil(waiting / progress.perMinute));
  return { ...base, done: false, message: `${sentText} About ${plural(minutes, "minute", "minutes")} left.` };
}
