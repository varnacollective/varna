import "server-only";
import { SmtpSender } from "./smtp-sender";
import type { EmailSender, OutgoingEmail, SendResult } from "./types";
import { maskEmail } from "./mask";

/**
 * Outbox settings, from the environment:
 *
 *   SMTP_HOST, SMTP_PORT (587), SMTP_USER, SMTP_PASS   the mail server
 *   INVITATION_FROM_EMAIL (SMTP_FROM, then SMTP_USER)  sender address
 *   INVITATION_FROM_NAME ("Varna Collective")          sender name
 *   INVITATION_REPLY_TO (VARNA_HELP_EMAIL, then the sender address)
 *   EMAIL_PER_MINUTE (30)    most emails sent per minute
 *   EMAIL_DAILY_LIMIT (400)  most emails sent per 24 hours
 *   EMAIL_WORKER_SECRET      lets the scheduled job start the worker
 *
 * Without SMTP settings, emails are only logged, and only outside
 * production: in production that is an error, never a silent "sent".
 */

export class OutboxConfigError extends Error {}

export interface OutboxLimits {
  perMinute: number;
  dailyLimit: number;
}

const env = (name: string): string | undefined => {
  const value = process.env[name]?.trim().replace(/^["']|["']$/g, "");
  return value ? value : undefined;
};

function whole(name: string, fallback: number, min: number, max: number): number {
  const raw = env(name);
  if (raw === undefined) return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new OutboxConfigError(`${name} must be a whole number from ${String(min)} to ${String(max)}.`);
  }
  return value;
}

export function outboxLimits(): OutboxLimits {
  return {
    perMinute: whole("EMAIL_PER_MINUTE", 30, 1, 120),
    dailyLimit: whole("EMAIL_DAILY_LIMIT", 400, 1, 100_000),
  };
}

export function workerSecret(): string | undefined {
  return env("EMAIL_WORKER_SECRET");
}

export function emailSender(): EmailSender {
  const host = env("SMTP_HOST");
  const user = env("SMTP_USER");
  const pass = env("SMTP_PASS");
  if (host && user && pass) {
    const fromEmail = env("INVITATION_FROM_EMAIL") ?? env("SMTP_FROM") ?? user;
    return new SmtpSender({
      host,
      port: whole("SMTP_PORT", 587, 1, 65_535),
      user,
      pass,
      fromEmail,
      fromName: env("INVITATION_FROM_NAME") ?? "Varna Collective",
      replyTo: env("INVITATION_REPLY_TO") ?? env("VARNA_HELP_EMAIL") ?? fromEmail,
    });
  }
  if (process.env.NODE_ENV === "production") {
    throw new OutboxConfigError("Email is not set up: SMTP_HOST, SMTP_USER and SMTP_PASS are needed.");
  }
  return new LogSender();
}

/** Development only: logs who an email is for (masked) instead of sending it. */
class LogSender implements EmailSender {
  send(email: OutgoingEmail): Promise<SendResult> {
    const messageId = `dev-${String(Date.now())}-${Math.random().toString(36).slice(2, 8)}`;
    console.info(`[email-outbox] Not sent (no SMTP settings): "${email.subject}" to ${maskEmail(email.to)}`);
    return Promise.resolve({ ok: true, messageId });
  }
  close(): void {}
}
