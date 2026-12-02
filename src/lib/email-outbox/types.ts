/**
 * Email outbox: emails wait in the `email_outbox` table and a server worker
 * sends them, so sending never depends on a browser tab.
 */

/** One queued email, as the worker sees it. */
export interface OutboxEmail {
  id: string;
  invitation_id: string;
  to_email: string;
  subject: string;
  html_body: string;
  text_body: string;
  /** Tries so far, including the one being made now. */
  attempts: number;
  /** A reminder leaves the invitation's status alone (it may already be opened). */
  kind?: "invite" | "reminder";
}

export type ClaimResult =
  | { state: "claimed"; email: OutboxEmail }
  /** Nothing queued. */
  | { state: "empty" }
  /** Emails are queued, but the next one is due later (a retry). */
  | { state: "waiting"; next_at: string }
  /** The daily limit is used up; sending resumes at `next_at`. */
  | { state: "daily_limit"; next_at: string };

/** The database side of the outbox (swappable, faked in tests). */
export interface OutboxStore {
  /** Take or renew the single-worker lease. False when another worker holds it. */
  lease(holder: string, seconds: number): Promise<boolean>;
  release(holder: string): Promise<void>;
  claim(dailyLimit: number, staleSeconds: number): Promise<ClaimResult>;
  markSent(email: OutboxEmail, messageId: string): Promise<void>;
  /** Back to the queue. `countAttempt: false` gives the try back (the problem was ours, not the email's). */
  retryLater(email: OutboxEmail, at: Date, error: string, countAttempt: boolean): Promise<void>;
  markFailed(email: OutboxEmail, error: string): Promise<void>;
  markNeedsCheck(email: OutboxEmail, error: string): Promise<void>;
}

export interface OutgoingEmail {
  to: string;
  subject: string;
  html: string;
  text: string;
}

/**
 * What happened to one send.
 *   temporary  try again later (counts as a try)
 *   permanent  the server refused this email for good
 *   unknown    it may have been sent: a person checks, it is never re-sent
 *   halt       a problem with our account or settings (login, sending
 *              limit): stop sending for now, the email keeps its tries
 */
export type SendResult =
  | { ok: true; messageId: string }
  | { ok: false; kind: "temporary" | "permanent" | "unknown" | "halt"; error: string };

/** The email service (SMTP today), swappable by config. */
export interface EmailSender {
  send(email: OutgoingEmail): Promise<SendResult>;
  close(): void;
}
