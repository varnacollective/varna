import "server-only";
import { z } from "zod/v4";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ClaimResult, OutboxEmail, OutboxStore } from "./types";

/**
 * The outbox in Supabase. Claims go through database functions (one claim
 * at a time, daily limit counted in the database); results are plain updates
 * that only apply while the email is still marked as being sent.
 */

const Email = z.object({
  id: z.string(),
  invitation_id: z.string(),
  to_email: z.string(),
  subject: z.string(),
  html_body: z.string(),
  text_body: z.string(),
  attempts: z.number().int(),
  kind: z.enum(["invite", "reminder"]).default("invite"),
});

const Claim = z.discriminatedUnion("state", [
  z.object({ state: z.literal("claimed"), email: Email }),
  z.object({ state: z.literal("empty") }),
  z.object({ state: z.literal("waiting"), next_at: z.string() }),
  z.object({ state: z.literal("daily_limit"), next_at: z.string() }),
]);

export class SupabaseOutboxStore implements OutboxStore {
  constructor(private readonly db: SupabaseClient) {}

  async lease(holder: string, seconds: number): Promise<boolean> {
    const { data, error } = await this.db
      .rpc("email_outbox_lease", { p_holder: holder, p_seconds: seconds })
      .overrideTypes<unknown, { merge: false }>();
    if (error) throw new Error(`Outbox lease failed: ${error.message}`);
    return data === true;
  }

  async release(holder: string): Promise<void> {
    await this.db.rpc("email_outbox_release", { p_holder: holder });
  }

  async claim(dailyLimit: number, staleSeconds: number): Promise<ClaimResult> {
    const { data, error } = await this.db
      .rpc("email_outbox_claim", { p_daily_limit: dailyLimit, p_stale_seconds: staleSeconds })
      .overrideTypes<unknown, { merge: false }>();
    if (error) throw new Error(`Outbox claim failed: ${error.message}`);
    return Claim.parse(data);
  }

  async markSent(email: OutboxEmail, messageId: string): Promise<void> {
    const sentAt = new Date().toISOString();
    await this.finish(email, { status: "sent", sent_at: sentAt, provider_message_id: messageId, last_error: null });
    const [invitation, history] = await Promise.all([
      // Only the invite marks the invitation sent: a reminder may go to one that's already opened.
      email.kind === "reminder"
        ? Promise.resolve({ error: null })
        : this.db
            .from("partner_invitations")
            .update({ status: "sent", sent_at: sentAt, provider_message_id: messageId })
            .eq("id", email.invitation_id),
      // A copy of what was sent, as the invitation's message history.
      this.db.from("invitation_messages").insert({
        invitation_id: email.invitation_id,
        direction: "outbound",
        subject: email.subject,
        html_body: email.html_body,
        plain_body: email.text_body,
        provider_message_id: messageId,
        status: "sent",
        sent_at: sentAt,
      }),
    ]);
    if (invitation.error) console.warn(`[email-outbox] Invitation not marked sent: ${invitation.error.message}`);
    if (history.error) console.warn(`[email-outbox] Message history not saved: ${history.error.message}`);
  }

  async retryLater(email: OutboxEmail, at: Date, error: string, countAttempt: boolean): Promise<void> {
    await this.finish(email, {
      status: "queued",
      next_attempt_at: at.toISOString(),
      last_error: error,
      ...(countAttempt ? {} : { attempts: Math.max(0, email.attempts - 1) }),
    });
  }

  async markFailed(email: OutboxEmail, error: string): Promise<void> {
    await this.finish(email, { status: "failed", last_error: error });
  }

  async markNeedsCheck(email: OutboxEmail, error: string): Promise<void> {
    await this.finish(email, { status: "needs_check", last_error: error });
  }

  private async finish(email: OutboxEmail, values: Record<string, unknown>): Promise<void> {
    const { error } = await this.db
      .from("email_outbox")
      .update({ ...values, updated_at: new Date().toISOString() })
      .eq("id", email.id)
      .eq("status", "sending");
    // Left as "sending", it becomes "needs check" later: never sent twice.
    if (error) throw new Error(`Outbox update failed: ${error.message}`);
  }
}
