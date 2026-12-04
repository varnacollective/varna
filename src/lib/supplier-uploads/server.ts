import "server-only";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { createAdminClient } from "@/utils/supabase/admin";
import {
  BUCKET,
  LIMITS,
  SNIFF_BYTES,
  contentMatches,
  fileProblem,
  limitMessage,
  maxBytesFor,
  pathBelongsTo,
  storagePath,
  type LimitHit,
} from "./rules";

/**
 * Supplier uploads go straight from the browser to storage, because our
 * server (Vercel) can't receive files over about 4.5 MB. The server checks
 * the file first and hands out a one-time upload link, then checks the
 * stored file again before recording it.
 */

export const StartBody = z.strictObject({
  questionRef: z.string().min(1).max(100),
  fileName: z.string().min(1).max(255),
  size: z.number().int().nonnegative(),
});

export const CancelBody = z.strictObject({
  path: z.string().min(1).max(400),
});

export const FinishBody = z.strictObject({
  questionRef: z.string().min(1).max(100),
  fileName: z.string().min(1).max(255),
  path: z.string().min(1).max(400),
  contentType: z.string().max(200),
});

const StoredInfo = z.object({ size: z.number() });
const StoredList = z.array(z.object({ name: z.string(), metadata: z.object({ size: z.number() }).nullable() }));
const Reserve = z.enum(["ok", "links_per_hour", "open_uploads", "files", "bytes"]);
const OpenLink = z.object({ id: z.string(), path: z.string() });

/** Refusals are logged (no file names or contents), so unusual activity shows up. */
function logRefusal(invitationId: string, reason: string): void {
  console.warn(JSON.stringify({ event: "supplier_upload_refused", invitationId, reason }));
}

/** What this supplier already has in storage, finished or not. */
async function storedTotals(invitationId: string): Promise<{ files: number; bytes: number } | null> {
  const { data, error } = await createAdminClient()
    .storage.from(BUCKET)
    .list(invitationId, { limit: 1000 });
  const parsed = StoredList.safeParse(data);
  if (error || !parsed.success) return null;
  const files = parsed.data.filter((o) => o.metadata !== null);
  return { files: files.length, bytes: files.reduce((sum, o) => sum + (o.metadata?.size ?? 0), 0) };
}

type Result<T> = { ok: true; value: T } | { ok: false; status: number; error: string };

export async function startUpload(
  invitationId: string,
  body: z.infer<typeof StartBody>,
): Promise<Result<{ path: string; signedUrl: string }>> {
  const problem = fileProblem({ name: body.fileName, size: body.size });
  if (problem) {
    logRefusal(invitationId, "file_rules");
    return { ok: false, status: 400, error: problem };
  }

  const stored = await storedTotals(invitationId);
  if (!stored) return { ok: false, status: 500, error: "The upload couldn't start. Please try again." };

  const admin = createAdminClient();
  const path = storagePath(invitationId, body.fileName, new Date(), randomBytes(4).toString("hex"));
  const reserved = await admin.rpc("supplier_upload_reserve", {
    p_invitation_id: invitationId,
    p_path: path,
    p_size: body.size,
    p_now: new Date().toISOString(),
    p_stored_files: stored.files,
    p_stored_bytes: stored.bytes,
    p_max_files: LIMITS.maxFiles,
    p_max_bytes: LIMITS.maxBytes,
    p_max_links_per_hour: LIMITS.linksPerHour,
    p_max_open: LIMITS.maxOpen,
    p_open_minutes: LIMITS.openMinutes,
  });
  const outcome = Reserve.safeParse(reserved.data);
  if (reserved.error || !outcome.success) {
    console.error("[supplier-uploads] Checking the limits failed:", reserved.error?.message ?? "unexpected answer");
    return { ok: false, status: 500, error: "The upload couldn't start. Please try again." };
  }
  if (outcome.data !== "ok") {
    const hit: LimitHit = outcome.data;
    logRefusal(invitationId, hit);
    return { ok: false, status: 429, error: limitMessage(hit) };
  }

  const { data, error } = await admin.storage.from(BUCKET).createSignedUploadUrl(path);
  if (error) {
    console.error("[supplier-uploads] Creating the upload link failed:", error.message);
    return { ok: false, status: 500, error: "The upload couldn't start. Please try again." };
  }
  return { ok: true, value: { path, signedUrl: data.signedUrl } };
}

/** The first bytes of a stored file, for the content check. */
async function firstBytes(path: string): Promise<Uint8Array | null> {
  const { data, error } = await createAdminClient().storage.from(BUCKET).createSignedUrl(path, 60);
  if (error) return null;
  try {
    const res = await fetch(data.signedUrl, { headers: { Range: `bytes=0-${String(SNIFF_BYTES - 1)}` } });
    if (!res.ok) return null;
    return new Uint8Array(await res.arrayBuffer()).slice(0, SNIFF_BYTES);
  } catch {
    return null;
  }
}

export interface DocumentRow {
  id: string;
  invitation_id: string;
  question_ref: string | null;
  file_path: string;
  file_name: string;
  file_size: number | null;
  mime_type: string | null;
  storage_bucket: string;
  status: string;
  uploaded_at: string;
}

export async function finishUpload(
  invitationId: string,
  body: z.infer<typeof FinishBody>,
): Promise<Result<DocumentRow>> {
  if (!pathBelongsTo(body.path, invitationId)) {
    return { ok: false, status: 400, error: "This upload doesn't belong to your assessment." };
  }
  const admin = createAdminClient();
  const storage = admin.storage.from(BUCKET);

  // Only an upload this supplier started, and that isn't finished or removed.
  const link = await admin
    .from("supplier_upload_links")
    .select("id")
    .eq("invitation_id", invitationId)
    .eq("path", body.path)
    .is("finished_at", null)
    .is("removed_at", null)
    .maybeSingle<{ id: string }>();
  if (link.error || !link.data) {
    logRefusal(invitationId, "unknown_upload");
    return { ok: false, status: 400, error: "Please upload the file again." };
  }
  const linkId = link.data.id;
  const refuse = async (reason: string, error: string): Promise<Result<DocumentRow>> => {
    logRefusal(invitationId, reason);
    await storage.remove([body.path]);
    await admin.from("supplier_upload_links").update({ removed_at: new Date().toISOString() }).eq("id", linkId);
    return { ok: false, status: 400, error };
  };

  // Trust the stored file, not what the browser says about it.
  const info = await storage.info(body.path);
  const stored = StoredInfo.safeParse(info.data);
  if (info.error || !stored.success) {
    return { ok: false, status: 400, error: "The file didn't arrive. Please upload it again." };
  }
  const size = stored.data.size;
  const problem = fileProblem({ name: body.fileName, size });
  if (problem || size > maxBytesFor(body.fileName)) {
    return refuse("stored_file_rules", problem ?? "This file is too large.");
  }
  const head = await firstBytes(body.path);
  if (!head) return { ok: false, status: 500, error: "The upload couldn't be checked. Please try again." };
  if (!contentMatches(body.fileName, head)) {
    return refuse("content_mismatch", `"${body.fileName}" doesn't look like the kind of file its name says. Please upload the original file.`);
  }

  const { data, error } = await admin
    .from("partner_documents")
    .insert({
      invitation_id: invitationId,
      question_ref: body.questionRef,
      file_path: body.path,
      file_name: body.fileName,
      file_size: size,
      mime_type: body.contentType || "application/octet-stream",
      storage_bucket: BUCKET,
      status: "uploaded",
      uploaded_at: new Date().toISOString(),
    })
    .select()
    .single<DocumentRow>();
  if (error) {
    console.error("[supplier-uploads] Recording the upload failed:", error.message);
    await storage.remove([body.path]);
    return { ok: false, status: 500, error: "The upload couldn't be saved. Please try again." };
  }
  await admin.from("supplier_upload_links").update({ finished_at: new Date().toISOString() }).eq("id", linkId);
  return { ok: true, value: data };
}

/** A 5-minute link to one of this supplier's own files, to open it. */
export async function fileLink(invitationId: string, documentId: string): Promise<Result<string>> {
  const admin = createAdminClient();
  const doc = await admin
    .from("partner_documents")
    .select("file_path, storage_bucket")
    .eq("id", documentId)
    .eq("invitation_id", invitationId)
    .maybeSingle<{ file_path: string; storage_bucket: string | null }>();
  if (doc.error || !doc.data) return { ok: false, status: 404, error: "File not found." };
  const { data, error } = await admin.storage.from(doc.data.storage_bucket ?? BUCKET).createSignedUrl(doc.data.file_path, 300);
  if (error) return { ok: false, status: 404, error: "This file is no longer stored. Please upload it again." };
  return { ok: true, value: data.signedUrl };
}

/**
 * Ends an upload the browser couldn't finish, at once: whatever arrived is
 * deleted and the upload stops counting as open, so failed tries never block
 * the supplier. Only this supplier's own unfinished upload; anything else is
 * a no-op.
 */
export async function cancelUpload(invitationId: string, path: string): Promise<Result<null>> {
  if (!pathBelongsTo(path, invitationId)) {
    return { ok: false, status: 400, error: "This upload doesn't belong to your assessment." };
  }
  const admin = createAdminClient();
  const link = await admin
    .from("supplier_upload_links")
    .select("id")
    .eq("invitation_id", invitationId)
    .eq("path", path)
    .is("finished_at", null)
    .is("removed_at", null)
    .maybeSingle<{ id: string }>();
  if (link.error) return { ok: false, status: 500, error: "Couldn't cancel the upload." };
  if (!link.data) return { ok: true, value: null };

  const removed = await admin.storage.from(BUCKET).remove([path]);
  if (removed.error) {
    console.error("[supplier-uploads] Removing a cancelled upload failed:", removed.error.message);
    return { ok: false, status: 500, error: "Couldn't cancel the upload." };
  }
  await admin.from("supplier_upload_links").update({ removed_at: new Date().toISOString() }).eq("id", link.data.id);
  return { ok: true, value: null };
}

/**
 * Deletes files whose upload was started but never finished (their link has
 * expired). Runs with the email worker's every-minute job; a few per run.
 */
export async function cleanupOpenUploads(now: Date = new Date(), batch = 20): Promise<number> {
  const admin = createAdminClient();
  const cutoff = new Date(now.getTime() - LIMITS.openMinutes * 60_000).toISOString();
  const { data, error } = await admin
    .from("supplier_upload_links")
    .select("id, path")
    .is("finished_at", null)
    .is("removed_at", null)
    .lt("created_at", cutoff)
    .order("created_at")
    .limit(batch);
  const links = z.array(OpenLink).safeParse(data);
  if (error || !links.success || links.data.length === 0) return 0;

  const removed = await admin.storage.from(BUCKET).remove(links.data.map((l) => l.path));
  if (removed.error) {
    console.error("[supplier-uploads] Cleaning up unfinished uploads failed:", removed.error.message);
    return 0;
  }
  await admin
    .from("supplier_upload_links")
    .update({ removed_at: now.toISOString() })
    .in(
      "id",
      links.data.map((l) => l.id),
    );
  return links.data.length;
}
