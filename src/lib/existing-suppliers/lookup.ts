import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { emailKey, exactPattern, nameKey } from "./names";

/**
 * Suppliers already on Varna: anyone who has submitted an assessment, for
 * any hotel. Matched by email only; the same name with another email is just
 * a warning for a person to check.
 */

export const SUBMITTED = ["submitted", "registration_completed"] as const;

export interface PastAssessment {
  invitationId: string;
  /** When it was submitted (ISO). */
  submittedAt: string;
}

interface Row {
  id: string;
  created_at: string;
  responses: { status: string; submitted_at: string | null }[];
}

/** The latest submitted assessment for this email, other than `except`. */
export async function latestAssessment(
  db: SupabaseClient,
  email: string,
  except: string | null = null,
): Promise<PastAssessment | null> {
  const key = emailKey(email);
  if (!key) return null;
  const { data, error } = await db
    .from("partner_invitations")
    .select("id, created_at, responses:partner_form_responses(status, submitted_at)")
    .ilike("contact_email", exactPattern(key))
    .in("status", [...SUBMITTED])
    .overrideTypes<Row[], { merge: false }>();
  if (error) throw new Error(`Looking up earlier assessments failed: ${error.message}`);
  let latest: PastAssessment | null = null;
  for (const row of data) {
    if (row.id === except) continue;
    const submitted = row.responses.filter((r) => r.status === "submitted").map((r) => r.submitted_at ?? row.created_at);
    const at = submitted.sort().at(-1) ?? row.created_at;
    if (!latest || at > latest.submittedAt) latest = { invitationId: row.id, submittedAt: at };
  }
  return latest;
}

export interface OnVarna {
  name: string;
  email: string;
}

/** Everyone on Varna, by loose company name, for the same-name warning. */
export async function onVarnaByName(db: SupabaseClient): Promise<Map<string, OnVarna[]>> {
  const { data, error } = await db
    .from("partner_invitations")
    .select("enterprise_name, contact_email")
    .in("status", [...SUBMITTED])
    .limit(10_000)
    .overrideTypes<{ enterprise_name: string; contact_email: string }[], { merge: false }>();
  if (error) throw new Error(`Reading suppliers on Varna failed: ${error.message}`);
  const byName = new Map<string, OnVarna[]>();
  for (const row of data) {
    const key = nameKey(row.enterprise_name);
    if (!key) continue;
    const list = byName.get(key) ?? [];
    if (!list.some((o) => emailKey(o.email) === emailKey(row.contact_email))) {
      list.push({ name: row.enterprise_name, email: emailKey(row.contact_email) });
    }
    byName.set(key, list);
  }
  return byName;
}

/** Of these emails, the ones that have submitted an assessment. */
export async function submittedEmails(db: SupabaseClient, emails: readonly string[]): Promise<Set<string>> {
  const keys = [...new Set(emails.map(emailKey).filter(Boolean))];
  if (keys.length === 0) return new Set();
  const { data, error } = await db
    .from("partner_invitations")
    .select("contact_email")
    .in("contact_email", keys)
    .in("status", [...SUBMITTED])
    .overrideTypes<{ contact_email: string }[], { merge: false }>();
  if (error) throw new Error(`Looking up suppliers on Varna failed: ${error.message}`);
  return new Set(data.map((r) => emailKey(r.contact_email)));
}
