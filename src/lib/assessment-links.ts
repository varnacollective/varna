/**
 * Assessment links: the private links suppliers use to fill in their assessment.
 *
 * Only the server reads or changes the assessment_links table (with the
 * service role); the public key has no access. Every use of a link checks it
 * first: it must exist, not be expired and not be submitted yet.
 */
import "server-only";
import { createAdminClient } from "@/utils/supabase/admin";

export interface AssessmentLink {
  uuid: string;
  enterprise_name: string;
  status: string | null;
  expires_at: string | null;
}

export type LinkCheck =
  | { state: "open"; link: AssessmentLink }
  | { state: "submitted"; link: AssessmentLink }
  | { state: "expired" }
  | { state: "not_found" };

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SUBMITTED_STATUSES = new Set(["submitted", "completed"]);

/** Decides what a link allows. Links without an expiry date count as expired. */
export function checkLink(link: AssessmentLink | null, now: Date): LinkCheck {
  if (!link) return { state: "not_found" };
  if (SUBMITTED_STATUSES.has((link.status ?? "").toLowerCase())) return { state: "submitted", link };
  if (!link.expires_at) return { state: "expired" };
  const expiresAt = new Date(link.expires_at);
  if (Number.isNaN(expiresAt.getTime()) || expiresAt <= now) return { state: "expired" };
  return { state: "open", link };
}

/** Looks up one link by its uuid and checks it. */
export async function getAssessmentLink(uuid: unknown, now = new Date()): Promise<LinkCheck> {
  if (typeof uuid !== "string" || !UUID_PATTERN.test(uuid)) return { state: "not_found" };

  const { data, error } = await createAdminClient()
    .from("assessment_links")
    .select("uuid, enterprise_name, status, expires_at")
    .eq("uuid", uuid)
    .maybeSingle<AssessmentLink>();

  if (error) throw new Error("Could not read the assessment link.");
  return checkLink(data, now);
}

/** Marks one link as submitted. */
export async function markLinkSubmitted(uuid: string, submittedAt: string): Promise<void> {
  const { error } = await createAdminClient()
    .from("assessment_links")
    .update({ status: "submitted", submitted_at: submittedAt })
    .eq("uuid", uuid);

  if (error) throw new Error("Could not mark the assessment link as submitted.");
}
