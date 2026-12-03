import "server-only";
import { randomUUID } from "node:crypto";
import { ACCEPTED_FILE, MAX_FILE_BYTES, MAX_FILES, UPLOAD_BUCKET } from "@/lib/list-uploads/files";
import { readReturnedEmails } from "@/lib/list-uploads/missing-emails-file";
import { readUpload } from "@/lib/list-uploads/read-upload";
import { createAdminClient } from "@/utils/supabase/admin";
import { z } from "zod/v4";
import type { MessageAttachment } from "./types";
import type { StoredAttachment } from "./store";

/**
 * Files attached in the chat. The browser sends them straight to private
 * storage (under chat/), like the upload page does. Nothing is read until
 * the assistant is asked to: then a file becomes a list (moved into the
 * list's folder and read by the List agent) or is taken as a returned
 * missing-emails Excel.
 */

export const NewAttachments = z.strictObject({
  sessionId: z.uuid().optional(),
  files: z
    .array(
      z.strictObject({
        name: z.string().trim().min(1).max(255).regex(ACCEPTED_FILE, "This kind of file can't be read"),
        size: z.int().positive().max(MAX_FILE_BYTES, "A file is over 15 MB"),
        type: z.string().max(255),
      }),
    )
    .min(1)
    .max(MAX_FILES),
});

const extensionOf = (name: string) => name.match(/\.[a-z0-9]+$/i)?.[0]?.toLowerCase() ?? "";

export async function createAttachments(
  userId: string,
  sessionId: string,
  files: z.infer<typeof NewAttachments>["files"],
): Promise<{ id: string; file_name: string; size_bytes: number; path: string; token: string }[]> {
  const db = createAdminClient();
  const rows = files.map((f) => {
    const id = randomUUID();
    return {
      id,
      session_id: sessionId,
      user_id: userId,
      file_name: f.name,
      mime_type: f.type || null,
      size_bytes: f.size,
      storage_path: `chat/${sessionId}/${id}${extensionOf(f.name)}`,
    };
  });
  const { error } = await db.from("chat_attachments").insert(rows);
  if (error) throw new Error(error.message);
  const targets = await Promise.all(rows.map((r) => db.storage.from(UPLOAD_BUCKET).createSignedUploadUrl(r.storage_path)));
  return rows.map((r, i) => {
    const target = targets.at(i);
    const data = target?.data;
    if (!data) throw new Error(target?.error.message ?? "No upload link");
    return { id: r.id, file_name: r.file_name, size_bytes: r.size_bytes, path: data.path, token: data.token };
  });
}

/** Small .xlsx files may be a returned missing-emails Excel: code checks, no AI. */
const MAX_RETURNED_BYTES = 4 * 1024 * 1024;

export async function describe(attachment: StoredAttachment): Promise<MessageAttachment> {
  const base = { id: attachment.id, file_name: attachment.file_name, size_bytes: attachment.size_bytes };
  if (!/\.xlsx$/i.test(attachment.file_name) || attachment.size_bytes > MAX_RETURNED_BYTES) return { ...base, kind: "list" };
  const bytes = await download(attachment.storage_path);
  return { ...base, kind: bytes && readReturnedEmails(bytes) ? "returned_emails" : "list" };
}

export async function download(path: string): Promise<Uint8Array | null> {
  const { data, error } = await createAdminClient().storage.from(UPLOAD_BUCKET).download(path);
  if (error) return null;
  return new Uint8Array(await data.arrayBuffer());
}

/** Reading takes at most this long, after the chat's reply. */
const READ_BUDGET_MS = 280_000;

/**
 * Make a list from attached files, for a hotel or Varna Collective (null), and start
 * reading it after the reply. Returns the new list's id.
 */
export async function listFromAttachments(
  attachments: readonly StoredAttachment[],
  hotelId: string | null,
  userId: string,
  background: (task: () => Promise<unknown>) => void,
): Promise<string> {
  const db = createAdminClient();
  const { data: upload, error } = await db
    .from("list_uploads")
    .insert({ client_id: hotelId, created_by: userId })
    .select("id")
    .single<{ id: string }>();
  if (error) throw new Error(error.message);

  const now = Date.now();
  const files = attachments.map((a, i) => {
    const id = randomUUID();
    return {
      id,
      upload_id: upload.id,
      file_name: a.file_name,
      mime_type: a.mime_type,
      size_bytes: a.size_bytes,
      sha256: "",
      storage_path: `${upload.id}/${id}${extensionOf(a.file_name)}`,
      created_at: new Date(now + i).toISOString(),
      from: a.storage_path,
    };
  });
  try {
    for (const f of files) {
      const { error: moveError } = await db.storage.from(UPLOAD_BUCKET).move(f.from, f.storage_path);
      if (moveError) throw new Error(`"${f.file_name}" could not be found in storage. Attach it again.`);
    }
    const { error: filesError } = await db.from("list_upload_files").insert(
      files.map((f) => ({
        id: f.id,
        upload_id: f.upload_id,
        file_name: f.file_name,
        mime_type: f.mime_type,
        size_bytes: f.size_bytes,
        sha256: f.sha256,
        storage_path: f.storage_path,
        created_at: f.created_at,
      })),
    );
    if (filesError) throw new Error(filesError.message);
  } catch (caught) {
    await db.from("list_uploads").delete().eq("id", upload.id);
    throw caught;
  }
  await db
    .from("chat_attachments")
    .update({ upload_id: upload.id, used_at: new Date().toISOString() })
    .in("id", attachments.map((a) => a.id));

  background(() =>
    readUpload(upload.id, () => undefined, AbortSignal.timeout(READ_BUDGET_MS)).catch((caught: unknown) => {
      console.error("[chat] Reading a list failed:", caught instanceof Error ? caught.message : caught);
    }),
  );
  return upload.id;
}
