import { superadminId, unauthorized } from "@/lib/list-uploads/auth";
import { UPLOAD_BUCKET } from "@/lib/list-uploads/files";
import { createAdminClient } from "@/utils/supabase/admin";

/**
 * A link to a file attached in the chat, valid for 5 minutes, for a quick
 * preview. Only the person who attached it gets one. Once the file was read
 * as a list it lives in that list's folder, so it is found there.
 */
export async function GET(_request: Request, ctx: RouteContext<"/api/superadmin/chat/attachments/[id]">) {
  const userId = await superadminId();
  if (!userId) return unauthorized();
  const { id } = await ctx.params;

  const db = createAdminClient();
  const { data: attachment } = await db
    .from("chat_attachments")
    .select("file_name, storage_path, upload_id")
    .eq("user_id", userId)
    .eq("id", id)
    .maybeSingle<{ file_name: string; storage_path: string; upload_id: string | null }>();
  if (!attachment) return Response.json({ error: "File not found." }, { status: 404 });

  let path = attachment.storage_path;
  if (attachment.upload_id) {
    const { data: file } = await db
      .from("list_upload_files")
      .select("storage_path")
      .eq("upload_id", attachment.upload_id)
      .eq("file_name", attachment.file_name)
      .limit(1)
      .maybeSingle<{ storage_path: string }>();
    if (file) path = file.storage_path;
  }
  const { data, error } = await db.storage.from(UPLOAD_BUCKET).createSignedUrl(path, 300);
  if (error) return Response.json({ error: "The file is no longer in storage." }, { status: 404 });
  return Response.json({ url: data.signedUrl }, { headers: { "Cache-Control": "no-store" } });
}
