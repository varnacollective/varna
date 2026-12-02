import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

/** Put one email in the outbox. The worker sends it. */

export interface QueuedEmail {
  invitation_id: string;
  client_id: string | null;
  to_email: string;
  subject: string;
  html_body: string;
  text_body: string;
  created_by: string;
  /** Defaults to "invite". A reminder carries its number, and each number is queued once. */
  kind?: "invite" | "reminder";
  reminder_number?: number;
}

export type QueueOutcome = { ok: true; id: string } | { ok: false; error: string };

export async function queueEmail(db: SupabaseClient, email: QueuedEmail): Promise<QueueOutcome> {
  const { data, error } = await db.from("email_outbox").insert(email).select("id").single<{ id: string }>();
  if (error) {
    // The partial unique index: this invitation already has an email waiting.
    if (error.code === "23505") return { ok: false, error: "This email is already queued." };
    return { ok: false, error: error.message };
  }
  return { ok: true, id: data.id };
}
