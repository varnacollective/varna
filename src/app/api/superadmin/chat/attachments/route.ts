import { badRequest, superadminId, unauthorized } from "@/lib/list-uploads/auth";
import { createAttachments, NewAttachments } from "@/lib/chat/attachments";
import { createSession, getSession } from "@/lib/chat/store";

/**
 * Attach files to a chat (starting one if needed): returns a one-time upload
 * link per file, so the browser sends them straight to private storage.
 */
export async function POST(request: Request) {
  const userId = await superadminId();
  if (!userId) return unauthorized();
  const parsed = NewAttachments.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return badRequest(parsed.error.issues[0]?.message ?? "Invalid request");

  const { sessionId, files } = parsed.data;
  const session = sessionId ? await getSession(userId, sessionId) : await createSession(userId, files[0]?.name ?? "New chat");
  if (!session) return Response.json({ error: "Chat not found." }, { status: 404 });
  try {
    return Response.json({ sessionId: session.id, files: await createAttachments(userId, session.id, files) });
  } catch (caught) {
    return Response.json({ error: caught instanceof Error ? caught.message : "The files could not be attached." }, { status: 500 });
  }
}
