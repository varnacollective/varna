import { superadminId, unauthorized } from "@/lib/list-uploads/auth";
import { listSessions } from "@/lib/chat/store";

/** The signed-in user's chats, newest first. */
export async function GET() {
  const userId = await superadminId();
  if (!userId) return unauthorized();
  return Response.json({ sessions: await listSessions(userId) });
}
