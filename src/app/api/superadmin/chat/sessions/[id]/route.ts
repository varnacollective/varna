import { superadminId, unauthorized } from "@/lib/list-uploads/auth";
import { UPLOAD_BUCKET } from "@/lib/list-uploads/files";
import { deleteSession, getSession, listActions, listMessages } from "@/lib/chat/store";
import { createAdminClient } from "@/utils/supabase/admin";

/** One chat (GET: its messages and action cards; DELETE: remove it). Only its owner sees it. */

export async function GET(_request: Request, ctx: RouteContext<"/api/superadmin/chat/sessions/[id]">) {
  const userId = await superadminId();
  if (!userId) return unauthorized();
  const { id } = await ctx.params;
  // All three at once (one round trip, not two); messages are only sent if the chat is the user's.
  const [session, messages, actions] = await Promise.all([getSession(userId, id), listMessages(id), listActions(id)]);
  if (!session) return Response.json({ error: "Chat not found." }, { status: 404 });
  const shown = { id: session.id, title: session.title, created_at: session.created_at, updated_at: session.updated_at };
  return Response.json({ session: shown, messages, actions });
}

export async function DELETE(_request: Request, ctx: RouteContext<"/api/superadmin/chat/sessions/[id]">) {
  const userId = await superadminId();
  if (!userId) return unauthorized();
  const { id } = await ctx.params;
  const { deleted, files } = await deleteSession(userId, id);
  if (!deleted) return Response.json({ error: "Chat not found." }, { status: 404 });
  // Attached files never read as a list go with the chat.
  if (files.length > 0) await createAdminClient().storage.from(UPLOAD_BUCKET).remove(files);
  return Response.json({ deleted: true });
}
