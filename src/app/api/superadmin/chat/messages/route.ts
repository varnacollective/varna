import { after } from "next/server";
import { z } from "zod/v4";
import { badRequest, superadminId, unauthorized } from "@/lib/list-uploads/auth";
import { describe } from "@/lib/chat/attachments";
import { ChatConfigError, chatAi } from "@/lib/chat/config";
import { createSession, getAttachments, getSession, listMessages, type NewMessage, type SessionState } from "@/lib/chat/store";
import { listSummary } from "@/lib/chat/tools/read";
import { chatTurn, dashboardNote } from "@/lib/chat/turn";
import type { ChatEvent } from "@/lib/chat/types";

/**
 * Send a message to the assistant (or tell it a list finished reading).
 * Streams the reply as one JSON object per line (see ChatEvent). Every
 * message is saved as it comes, so closing the panel loses nothing.
 */

// The reply, then reading a list or sending emails after it.
export const maxDuration = 300;

const Body = z
  .strictObject({
    sessionId: z.uuid().optional(),
    text: z.string().trim().max(4000).optional(),
    attachmentIds: z.array(z.uuid()).max(20).optional(),
    /** The panel saw a list finish reading. */
    listRead: z.uuid().optional(),
  })
  .refine((b) => Boolean(b.text) || (b.attachmentIds?.length ?? 0) > 0 || b.listRead !== undefined, "Type a message.");

export async function POST(request: Request) {
  const userId = await superadminId();
  if (!userId) return unauthorized();
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return badRequest(parsed.error.issues[0]?.message ?? "Invalid request");
  const body = parsed.data;

  let ai;
  try {
    ai = chatAi();
  } catch (caught) {
    if (caught instanceof ChatConfigError) return Response.json({ error: caught.message }, { status: 503 });
    throw caught;
  }

  let session: SessionState | null;
  if (body.sessionId) {
    session = await getSession(userId, body.sessionId);
    if (!session) return Response.json({ error: "Chat not found." }, { status: 404 });
  } else {
    if (body.listRead) return badRequest("Which chat?");
    session = await createSession(userId, titleOf(body.text ?? "Attached files"));
  }

  const first = await firstMessage(userId, session, body);
  if (!first) return Response.json({ skipped: true });

  const origin = new URL(request.url).origin;
  const encoder = new TextEncoder();
  const current = session;
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const emit = (event: ChatEvent) => {
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        } catch {
          // The panel went away; the chat is saved regardless.
        }
      };
      emit({ type: "session", session: { id: current.id, title: current.title, created_at: current.created_at, updated_at: current.updated_at } });
      try {
        await chatTurn({
          session: current,
          ai,
          context: { userId, sessionId: current.id, origin, background: (task) => after(task) },
          first,
          emit,
          today: new Date().toISOString().slice(0, 10),
        });
      } catch (caught) {
        console.error("[chat] Turn failed:", caught instanceof Error ? caught.message : caught);
        emit({ type: "error", message: "Something went wrong. Try again." });
      }
      emit({ type: "done" });
      try {
        controller.close();
      } catch {
        // Already closed by the panel.
      }
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" },
  });
}

function titleOf(text: string): string {
  const line = text.split("\n")[0]?.trim() ?? "";
  return line.length > 60 ? `${line.slice(0, 57)}…` : line || "New chat";
}

/** The message that starts the turn, or null when there's nothing new to say. */
async function firstMessage(userId: string, session: SessionState, body: z.infer<typeof Body>): Promise<NewMessage | null> {
  if (body.listRead) {
    // Once per list: the panel may ask twice (two tabs, a reload).
    const said = (await listMessages(session.id)).some(
      (m) => m.kind === "event" && m.parts.some((p) => p.type === "text" && p.text.includes(body.listRead ?? "")),
    );
    const list = await listSummary(body.listRead);
    if (said || !list || list.status === "reading") return null;
    const files = list.files.join(", ");
    const text =
      list.status === "review" || list.status === "done"
        ? `The list ${files} (list_id ${list.list_id}, ${list.hotel}) finished reading: ${String(list.suppliers)} suppliers, ${String(list.ready)} ready, ${String(list.needs_attention)} need attention, ${String(list.missing_email)} missing an email${list.already_in_hotel > 0 ? `, ${String(list.already_in_hotel)} already among this hotel's suppliers` : ""}${list.parts_not_read.length > 0 ? `, and ${String(list.parts_not_read.length)} parts could not be read` : ""}. Sum it up for the user and suggest the next step (see "When a list has been read").${list.hotel_id === "none" ? " It is in Varna Collective: ask which hotel it is for." : ""}`
        : `The list ${files} (list_id ${list.list_id}) could not be read: ${list.error ?? list.status}. Tell the user.`;
    return { message: dashboardNote(text), kind: "event" };
  }

  const attachments = await getAttachments(userId, session.id, body.attachmentIds ?? []);
  if (attachments.length < (body.attachmentIds?.length ?? 0)) return null;
  return {
    message: { role: "user", parts: body.text ? [{ type: "text", text: body.text }] : [] },
    attachments: await Promise.all(attachments.map(describe)),
  };
}
