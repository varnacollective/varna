import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Answers, UploadedDoc } from "@/lib/assessment/required";
import { queueEmail } from "@/lib/email-outbox/queue";
import {
  composeReminder,
  inputFor,
  INVITATION_COLUMNS,
  settingsFor,
  type ReminderInvitation,
  type SentReminders,
} from "./compose";
import { AWAITING, cleanSettings, dueReminder, isSendingHour, reminderView, type ReminderSettings, type ReminderView } from "./schedule";

/**
 * Reminders against the database: queue the ones that are due (the
 * every-15-minutes job), and read where each invitation stands (dashboard).
 * Reminders go through the email outbox like invites, so they share its
 * sending limits, retries and history.
 */

/** Most reminders queued in one run; the rest wait for the next. */
const PER_RUN = 100;
/** Ids per `in (...)` filter, to keep request URLs short. */
const CHUNK = 200;

const NONE: SentReminders = { count: 0, lastAt: null };

/** The defaults on the Notifications page. */
export async function defaultSettings(db: SupabaseClient): Promise<ReminderSettings> {
  const { data } = await db
    .from("notification_settings")
    .select("reminder_max_count, reminder_window_days, reminder_min_gap_hours")
    .limit(1)
    .maybeSingle<{ reminder_max_count: number; reminder_window_days: number; reminder_min_gap_hours: number }>();
  return cleanSettings({
    maxCount: data?.reminder_max_count,
    windowDays: data?.reminder_window_days,
    minGapHours: data?.reminder_min_gap_hours,
  });
}

/** Reminders queued so far, per invitation. Any outcome counts: a failed one isn't sent again. */
export async function sentReminders(db: SupabaseClient, invitationIds: readonly string[]): Promise<Map<string, SentReminders>> {
  const result = new Map<string, SentReminders>();
  for (let i = 0; i < invitationIds.length; i += CHUNK) {
    const { data, error } = await db
      .from("email_outbox")
      .select("invitation_id, reminder_number, created_at")
      .eq("kind", "reminder")
      .in("invitation_id", invitationIds.slice(i, i + CHUNK))
      .overrideTypes<{ invitation_id: string; reminder_number: number; created_at: string }[], { merge: false }>();
    if (error) throw new Error(`Reading reminders failed: ${error.message}`);
    for (const row of data) {
      const seen = result.get(row.invitation_id) ?? NONE;
      result.set(row.invitation_id, {
        count: Math.max(seen.count, row.reminder_number),
        lastAt: !seen.lastAt || row.created_at > seen.lastAt ? row.created_at : seen.lastAt,
      });
    }
  }
  return result;
}

/** The saved draft and documents, to say what's left. */
async function draftOf(db: SupabaseClient, invitationId: string): Promise<{ answers: Answers | null; docs: UploadedDoc[] }> {
  const [response, docs] = await Promise.all([
    db
      .from("partner_form_responses")
      .select("answers")
      .eq("invitation_id", invitationId)
      .eq("status", "draft")
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle<{ answers: Answers | null }>(),
    db
      .from("partner_documents")
      .select("question_ref")
      .eq("invitation_id", invitationId)
      .overrideTypes<UploadedDoc[], { merge: false }>(),
  ]);
  if (response.error) throw new Error(`Reading the draft failed: ${response.error.message}`);
  return { answers: response.data?.answers ?? null, docs: docs.data ?? [] };
}

export interface ReminderRun {
  queued: number;
  /** Not queued because something went wrong; tried again next run. */
  failed: number;
  /** Outside sending hours: nothing was checked. */
  closed?: true;
}

/** Queue every reminder that is due now. Safe to run twice at once: each reminder number is queued once. */
export async function queueDueReminders(db: SupabaseClient, now: Date, siteUrl: string): Promise<ReminderRun> {
  if (!isSendingHour(now)) return { queued: 0, failed: 0, closed: true };

  const { data, error } = await db
    .from("partner_invitations")
    .select(INVITATION_COLUMNS)
    .in("status", [...AWAITING])
    .not("sent_at", "is", null)
    .is("reminders_stopped_at", null)
    .gt("expires_at", now.toISOString())
    .overrideTypes<ReminderInvitation[], { merge: false }>();
  if (error) throw new Error(`Reading invitations failed: ${error.message}`);
  if (data.length === 0) return { queued: 0, failed: 0 };

  const [defaults, sent] = await Promise.all([defaultSettings(db), sentReminders(db, data.map((i) => i.id))]);

  let queued = 0;
  let failed = 0;
  for (const invitation of data) {
    if (queued >= PER_RUN) break;
    const next = dueReminder(inputFor(invitation, sent.get(invitation.id) ?? NONE), settingsFor(invitation, defaults), now);
    if (!next) continue;
    try {
      const { answers, docs } = invitation.status === "accepted" ? await draftOf(db, invitation.id) : { answers: null, docs: [] };
      const email = composeReminder({ invitation, last: next.last, answers, docs, siteUrl, now });
      const result = await queueEmail(db, {
        invitation_id: invitation.id,
        client_id: invitation.client_id,
        to_email: invitation.contact_email,
        subject: email.subject,
        html_body: email.html,
        text_body: email.text,
        created_by: "reminders",
        kind: "reminder",
        reminder_number: next.number,
      });
      // "Already queued": another run (or the invite) got there first.
      if (result.ok) queued += 1;
      else if (!result.error.includes("already queued")) throw new Error(result.error);
    } catch (err) {
      failed += 1;
      console.error(`[reminders] Invitation ${invitation.id}: ${err instanceof Error ? err.message : "unknown error"}`);
    }
  }
  return { queued, failed };
}

/** Where each invitation's reminders stand, for the dashboard. */
export async function reminderViews(db: SupabaseClient, invitationIds: readonly string[], now: Date): Promise<Map<string, ReminderView>> {
  const views = new Map<string, ReminderView>();
  if (invitationIds.length === 0) return views;
  const rows: ReminderInvitation[] = [];
  for (let i = 0; i < invitationIds.length; i += CHUNK) {
    const { data, error } = await db
      .from("partner_invitations")
      .select(INVITATION_COLUMNS)
      .in("id", invitationIds.slice(i, i + CHUNK))
      .overrideTypes<ReminderInvitation[], { merge: false }>();
    if (error) throw new Error(`Reading invitations failed: ${error.message}`);
    rows.push(...data);
  }
  const [defaults, sent] = await Promise.all([defaultSettings(db), sentReminders(db, rows.map((r) => r.id))]);
  for (const row of rows) {
    views.set(row.id, reminderView(inputFor(row, sent.get(row.id) ?? NONE), settingsFor(row, defaults), now));
  }
  return views;
}

/** Stop or restart one invitation's reminders. */
export async function setRemindersStopped(
  db: SupabaseClient,
  invitationId: string,
  stop: boolean,
  userId: string,
): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const { data, error } = await db
    .from("partner_invitations")
    .update(stop ? { reminders_stopped_at: new Date().toISOString(), reminders_stopped_by: userId } : { reminders_stopped_at: null, reminders_stopped_by: null })
    .eq("id", invitationId)
    .select("id")
    .overrideTypes<{ id: string }[], { merge: false }>();
  if (error) return { ok: false, status: 500, error: `Couldn't change the reminders: ${error.message}` };
  if (data.length === 0) return { ok: false, status: 404, error: "Invitation not found." };
  await db.from("audit_log").insert({
    user_id: userId,
    action: stop ? "stop_reminders" : "restart_reminders",
    entity_type: "partner_invitation",
    entity_id: invitationId,
  });
  return { ok: true };
}
