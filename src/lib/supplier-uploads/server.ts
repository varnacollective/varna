import "server-only";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { createAdminClient } from "@/utils/supabase/admin";
import { BUCKET, fileProblem, maxBytesFor, pathBelongsTo, storagePath } from "./rules";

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

export const FinishBody = z.strictObject({
  questionRef: z.string().min(1).max(100),
  fileName: z.string().min(1).max(255),
  path: z.string().min(1).max(400),
  contentType: z.string().max(200),
});

const StoredInfo = z.object({ size: z.number() });

type Result<T> = { ok: true; value: T } | { ok: false; status: number; error: string };

export async function startUpload(
  invitationId: string,
  body: z.infer<typeof StartBody>,
): Promise<Result<{ path: string; signedUrl: string }>> {
  const problem = fileProblem({ name: body.fileName, size: body.size });
  if (problem) return { ok: false, status: 400, error: problem };

  const path = storagePath(invitationId, body.fileName, new Date(), randomBytes(4).toString("hex"));
  const { data, error } = await createAdminClient().storage.from(BUCKET).createSignedUploadUrl(path);
  if (error) {
    console.error("[supplier-uploads] Creating the upload link failed:", error.message);
    return { ok: false, status: 500, error: "The upload couldn't start. Please try again." };
  }
  return { ok: true, value: { path, signedUrl: data.signedUrl } };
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

  // Trust the stored file, not what the browser says about it.
  const info = await storage.info(body.path);
  const stored = StoredInfo.safeParse(info.data);
  if (info.error || !stored.success) {
    return { ok: false, status: 400, error: "The file didn't arrive. Please upload it again." };
  }
  const size = stored.data.size;
  const problem = fileProblem({ name: body.fileName, size });
  if (problem || size > maxBytesFor(body.fileName)) {
    await storage.remove([body.path]);
    return { ok: false, status: 400, error: problem ?? "This file is too large." };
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
  return { ok: true, value: data };
}
