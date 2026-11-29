import "server-only";
import nodemailer, { type Transporter } from "nodemailer";
import type { EmailSender, OutgoingEmail, SendResult } from "./types";

/**
 * Sends through an SMTP server (Google Workspace today). One connection is
 * opened per worker run and reused for every email.
 */

export interface SmtpSettings {
  host: string;
  port: number;
  user: string;
  pass: string;
  fromEmail: string;
  fromName: string;
  replyTo: string;
}

export class SmtpSender implements EmailSender {
  private transport: Transporter | null = null;

  constructor(private readonly settings: SmtpSettings) {}

  async send(email: OutgoingEmail): Promise<SendResult> {
    const { host, port, user, pass, fromEmail, fromName, replyTo } = this.settings;
    this.transport ??= nodemailer.createTransport({
      pool: true,
      maxConnections: 1,
      host,
      port,
      secure: port === 465,
      auth: { user, pass },
    });
    try {
      const info = (await this.transport.sendMail({
        from: { name: fromName, address: fromEmail },
        to: email.to,
        replyTo,
        subject: email.subject,
        text: email.text,
        html: email.html,
      })) as { messageId?: string };
      return { ok: true, messageId: info.messageId ?? `smtp-${String(Date.now())}` };
    } catch (error) {
      return { ok: false, ...classifySmtpError(error) };
    }
  }

  close(): void {
    this.transport?.close();
    this.transport = null;
  }
}

interface SmtpErrorFields {
  code?: unknown;
  command?: unknown;
  responseCode?: unknown;
  response?: unknown;
  message?: unknown;
}

/**
 * Sorts an SMTP error into what the worker should do.
 *   • Login problems and Google's sending limits (5.4.5, 4.7.28)
 *     → halt: the account, not the email, is the problem.
 *   • 5xx → permanent; 4xx → temporary.
 *   • Lost connection after the message was handed over (DATA) with no
 *     reply → unknown: it may have gone out.
 *   • Any other connection problem before that → temporary.
 */
export function classifySmtpError(error: unknown): { kind: "temporary" | "permanent" | "unknown" | "halt"; error: string } {
  const e = (typeof error === "object" && error !== null ? error : {}) as SmtpErrorFields;
  const response = typeof e.response === "string" ? e.response : "";
  const message = typeof e.message === "string" ? e.message : "The email server failed.";
  const text = response || message;
  const responseCode = typeof e.responseCode === "number" ? e.responseCode : null;

  if (e.code === "EAUTH" || /\b5\.4\.5\b|\b4\.7\.28\b|sending limit|rate limit/i.test(text)) {
    return { kind: "halt", error: text };
  }
  if (responseCode !== null && responseCode >= 500) return { kind: "permanent", error: text };
  if (responseCode !== null && responseCode >= 400) return { kind: "temporary", error: text };
  if (e.command === "DATA") return { kind: "unknown", error: text };
  return { kind: "temporary", error: text };
}
