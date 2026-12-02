import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

/** Where each invitation's email is, for the progress screen. */

export type OutboxStatus = "queued" | "sending" | "sent" | "failed" | "needs_check";

export interface EmailProgress {
  invitation_id: string;
  status: OutboxStatus;
  last_error: string | null;
  next_attempt_at: string;
}

export interface OutboxProgress {
  emails: EmailProgress[];
  /** Sent (or being sent) in the last 24 hours, across everyone. */
  usedToday: number;
  dailyLimit: number;
  perMinute: number;
}

export async function outboxProgress(
  db: SupabaseClient,
  invitationIds: string[],
  limits: { dailyLimit: number; perMinute: number },
): Promise<OutboxProgress> {
  const since = new Date(Date.now() - 24 * 3600_000).toISOString();
  const [rows, used] = await Promise.all([
    db
      .from("email_outbox")
      .select("invitation_id, status, last_error, next_attempt_at, created_at")
      .in("invitation_id", invitationIds)
      // The invite itself; reminders aren't part of sending a list.
      .eq("kind", "invite")
      .order("created_at", { ascending: false })
      .overrideTypes<(EmailProgress & { created_at: string })[], { merge: false }>(),
    db
      .from("email_outbox")
      .select("id", { count: "exact", head: true })
      .or(`status.eq.sending,sent_at.gt.${since}`),
  ]);
  if (rows.error) throw new Error(rows.error.message);
  if (used.error) throw new Error(used.error.message);

  // Newest email per invitation.
  const latest = new Map<string, EmailProgress>();
  for (const { invitation_id, status, last_error, next_attempt_at } of rows.data) {
    if (!latest.has(invitation_id)) latest.set(invitation_id, { invitation_id, status, last_error, next_attempt_at });
  }
  return { emails: [...latest.values()], usedToday: used.count ?? 0, ...limits };
}
