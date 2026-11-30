import { after } from "next/server";
import { z } from "zod/v4";
import { badRequest, superadminId, unauthorized } from "@/lib/list-uploads/auth";
import { cancelAction, confirmAction, undoAction } from "@/lib/chat/actions";
import { addMessage, getAction, listMessages } from "@/lib/chat/store";
import { dashboardNote } from "@/lib/chat/turn";

/** Confirm or Cancel a prepared send, or Undo a change, from an action card. */

// Room for the email worker that starts after a Confirm.
export const maxDuration = 300;

const Body = z.strictObject({ do: z.enum(["confirm", "cancel", "undo"]) });

export async function POST(request: Request, ctx: RouteContext<"/api/superadmin/chat/actions/[id]">) {
  const userId = await superadminId();
  if (!userId) return unauthorized();
  const { id } = await ctx.params;
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return badRequest("Unknown action.");

  const result =
    parsed.data.do === "confirm"
      ? await confirmAction(userId, id, { origin: new URL(request.url).origin, background: (task) => after(task) })
      : parsed.data.do === "cancel"
        ? await cancelAction(userId, id)
        : await undoAction(userId, id);
  if (!result.ok) return Response.json({ error: result.error }, { status: result.status });

  // The assistant reads this note next time, so it knows what happened.
  const stored = await getAction(userId, id);
  let message = null;
  if (stored) {
    const seq = ((await listMessages(stored.session_id)).at(-1)?.seq ?? 0) + 1;
    message = await addMessage(stored.session_id, seq, { message: dashboardNote(result.note), kind: "event" });
  }
  return Response.json({ action: result.action, message });
}
