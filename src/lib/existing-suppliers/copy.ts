import "server-only";
import { randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod/v4";
import { storagePath } from "@/lib/supplier-uploads/rules";
import { latestAssessment, type PastAssessment } from "./lookup";

/**
 * A supplier already on Varna chooses, before the form opens, whether to copy
 * their latest submitted assessment into this one or start fresh. Copying
 * takes the answers and the documents (each file copied, so the earlier
 * assessment never changes). Matched by email: only the person who signs in
 * with the same address can copy.
 */

export const CopyBody = z.strictObject({ choice: z.enum(["copy", "fresh"]) });
export type CopyChoice = z.infer<typeof CopyBody>["choice"];

/** Documents not worth copying: a reviewer turned them down. */
const NOT_COPIED = new Set(["rejected", "expired", "re_upload_requested"]);

export interface Target {
  id: string;
  status: string;
  contact_email: string;
  copy_from: string | null;
  copy_choice: CopyChoice | null;
}

/** What the choice page needs: the assessment that would be copied, or null when there's no choice to make. */
export async function pendingChoice(db: SupabaseClient, target: Target): Promise<PastAssessment | null> {
  if (!target.copy_from || target.copy_choice) return null;
  if (!["pending", "sent", "delivered", "accepted"].includes(target.status)) return null;
  return latestAssessment(db, target.contact_email, target.id);
}

export type CopyOutcome =
  | { ok: true; copied: boolean; files: number; failedFiles: number }
  | { ok: false; status: number; error: string };

interface DocumentRow {
  question_ref: string | null;
  file_path: string;
  file_name: string;
  file_size: number | null;
  mime_type: string | null;
  storage_bucket: string;
  file_hash: string | null;
  status: string;
}

export async function chooseCopy(db: SupabaseClient, invitationId: string, choice: CopyChoice, now = new Date()): Promise<CopyOutcome> {
  const { data: target, error } = await db
    .from("partner_invitations")
    .select("id, status, contact_email, copy_from, copy_choice")
    .eq("id", invitationId)
    .maybeSingle<Target>();
  if (error || !target) return { ok: false, status: 404, error: "Invitation not found." };
  if (target.copy_choice) return { ok: true, copied: target.copy_choice === "copy", files: 0, failedFiles: 0 };
  const source = await pendingChoice(db, target);
  if (!source && choice === "copy") return { ok: false, status: 409, error: "There's no earlier assessment to copy." };

  // Claim the choice first, so a double click can't copy twice.
  const claimed = await db
    .from("partner_invitations")
    .update({ copy_choice: choice, copy_decided_at: now.toISOString() })
    .eq("id", target.id)
    .is("copy_choice", null)
    .select("id")
    .overrideTypes<{ id: string }[], { merge: false }>();
  if (claimed.error) return { ok: false, status: 500, error: "Saving your choice failed. Please try again." };
  if (claimed.data.length === 0) return { ok: true, copied: false, files: 0, failedFiles: 0 };
  if (choice === "fresh" || !source) {
    await audit(db, target.id, { choice, from: null });
    return { ok: true, copied: false, files: 0, failedFiles: 0 };
  }

  const answers = await copyAnswers(db, source.invitationId, target.id, now);
  if (!answers) {
    // Nothing copied: let them choose again.
    await db.from("partner_invitations").update({ copy_choice: null, copy_decided_at: null }).eq("id", target.id);
    return { ok: false, status: 500, error: "Copying your answers failed. Please try again." };
  }
  const { files, failedFiles } = await copyDocuments(db, source.invitationId, target.id, now);
  await audit(db, target.id, { choice, from: source.invitationId, files, failedFiles });
  return { ok: true, copied: true, files, failedFiles };
}

/** The source's latest submitted answers become this invitation's draft. */
async function copyAnswers(db: SupabaseClient, from: string, to: string, now: Date): Promise<boolean> {
  const { data: response, error } = await db
    .from("partner_form_responses")
    .select("answers")
    .eq("invitation_id", from)
    .eq("status", "submitted")
    .order("submitted_at", { ascending: false })
    .limit(1)
    .maybeSingle<{ answers: Record<string, unknown> }>();
  if (error || !response) return false;
  const at = now.toISOString();
  const { data: draft } = await db
    .from("partner_form_responses")
    .select("id")
    .eq("invitation_id", to)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle<{ id: string }>();
  const saved = draft
    ? await db.from("partner_form_responses").update({ answers: response.answers, updated_at: at }).eq("id", draft.id)
    : await db.from("partner_form_responses").insert({
        invitation_id: to,
        answers: response.answers,
        version: 1,
        status: "draft",
        created_at: at,
        updated_at: at,
      });
  return !saved.error;
}

/** Each document is copied to this invitation's own folder. A file that fails is skipped and counted. */
async function copyDocuments(db: SupabaseClient, from: string, to: string, now: Date): Promise<{ files: number; failedFiles: number }> {
  const { data, error } = await db
    .from("partner_documents")
    .select("question_ref, file_path, file_name, file_size, mime_type, storage_bucket, file_hash, status")
    .eq("invitation_id", from)
    .overrideTypes<DocumentRow[], { merge: false }>();
  if (error) return { files: 0, failedFiles: 0 };
  let files = 0;
  let failedFiles = 0;
  for (const doc of data.filter((d) => !NOT_COPIED.has(d.status))) {
    const path = storagePath(to, doc.file_name, now, randomBytes(4).toString("hex"));
    const copied = await db.storage.from(doc.storage_bucket).copy(doc.file_path, path);
    if (copied.error) {
      console.error("[existing-suppliers] Copying a document failed:", copied.error.message);
      failedFiles += 1;
      continue;
    }
    const { error: rowError } = await db.from("partner_documents").insert({
      invitation_id: to,
      question_ref: doc.question_ref,
      file_path: path,
      file_name: doc.file_name,
      file_size: doc.file_size,
      mime_type: doc.mime_type,
      storage_bucket: doc.storage_bucket,
      file_hash: doc.file_hash,
      status: "uploaded",
      uploaded_at: now.toISOString(),
    });
    if (rowError) {
      await db.storage.from(doc.storage_bucket).remove([path]);
      failedFiles += 1;
      continue;
    }
    files += 1;
  }
  return { files, failedFiles };
}

async function audit(db: SupabaseClient, invitationId: string, state: Record<string, unknown>): Promise<void> {
  await db.from("audit_log").insert({
    action: "existing_supplier_choice",
    entity_type: "partner_invitations",
    entity_id: invitationId,
    after_state: state,
  });
}
