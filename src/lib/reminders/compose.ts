import { missingRequired, REQUIREMENTS, type Answers, type UploadedDoc } from "@/lib/assessment/required";
import type { RenderedEmail } from "@/lib/email/invitation-template";
import { renderReminderEmail } from "@/lib/email/reminder-template";
import { cleanSettings, DEFAULT_REMINDER_SETTINGS, type ReminderInput, type ReminderSettings } from "./schedule";

/** An invitation as the reminders read it (one row of `INVITATION_COLUMNS`). */
export interface ReminderInvitation {
  id: string;
  slug: string;
  status: string;
  client_id: string | null;
  enterprise_name: string;
  contact_person: string | null;
  contact_email: string;
  invitation_url: string | null;
  sent_at: string | null;
  expires_at: string | null;
  copy_from: string | null;
  copy_choice: string | null;
  reminders_stopped_at: string | null;
  client: {
    client_name: string | null;
    assessment_deadline: string | null;
    reminder_max_count: number | null;
    reminder_window_days: number | null;
    reminder_min_gap_hours: number | null;
  } | null;
}

export const INVITATION_COLUMNS =
  "id, slug, status, client_id, enterprise_name, contact_person, contact_email, invitation_url, sent_at, expires_at, " +
  "copy_from, copy_choice, reminders_stopped_at, " +
  "client:client_master(client_name, assessment_deadline, reminder_max_count, reminder_window_days, reminder_min_gap_hours)";

/** The reminders already queued for one invitation. */
export interface SentReminders {
  count: number;
  lastAt: string | null;
}

/** The hotel's own settings, else the defaults. */
export function settingsFor(invitation: ReminderInvitation, defaults: ReminderSettings = DEFAULT_REMINDER_SETTINGS): ReminderSettings {
  const c = invitation.client;
  if (!c) return defaults;
  return cleanSettings({
    maxCount: c.reminder_max_count ?? defaults.maxCount,
    windowDays: c.reminder_window_days ?? defaults.windowDays,
    minGapHours: c.reminder_min_gap_hours ?? defaults.minGapHours,
  });
}

export function inputFor(invitation: ReminderInvitation, sent: SentReminders): ReminderInput {
  return {
    status: invitation.status,
    sentAt: invitation.sent_at,
    expiresAt: invitation.expires_at,
    stoppedAt: invitation.reminders_stopped_at,
    sent: sent.count,
    lastAt: sent.lastAt,
  };
}

/** The hotel's deadline, only while it's still ahead (end of that day, India time). */
export function deadlineAhead(deadline: string | null | undefined, now: Date): string | null {
  if (!deadline || !/^\d{4}-\d{2}-\d{2}$/.test(deadline)) return null;
  return Date.parse(`${deadline}T23:59:59+05:30`) >= now.getTime() ? deadline : null;
}

/** Required questions answered so far, or null when they haven't started (no saved answers). */
export function progressOf(answers: Answers | null, docs: readonly UploadedDoc[]) {
  if (!answers) return null;
  const applies = REQUIREMENTS.filter((r) => !r.applies || r.applies(answers));
  const missing = missingRequired(answers, docs);
  return {
    answered: applies.length - missing.length,
    total: applies.length,
    missing: missing.map((r) => (r.ref === "Documents" ? `Upload: ${r.label}` : `${r.ref} ${r.label}`)),
  };
}

export interface ComposeInput {
  invitation: ReminderInvitation;
  last: boolean;
  /** The saved draft's answers; null when there is none. */
  answers: Answers | null;
  docs: readonly UploadedDoc[];
  siteUrl: string;
  now: Date;
}

export function composeReminder({ invitation, last, answers, docs, siteUrl, now }: ComposeInput): RenderedEmail {
  return renderReminderEmail({
    contact_person: invitation.contact_person ?? "",
    enterprise_name: invitation.enterprise_name,
    invitation_url: invitation.invitation_url || `${siteUrl.replace(/\/+$/, "")}/invitation/${invitation.slug}`,
    client_name: invitation.client?.client_name ?? null,
    invited_at: invitation.sent_at,
    expires_at: invitation.expires_at,
    deadline: deadlineAhead(invitation.client?.assessment_deadline, now),
    last,
    progress: progressOf(answers, docs),
    can_copy: !!invitation.copy_from && !invitation.copy_choice,
  });
}
