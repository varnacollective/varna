/** POST { reply }: the team answers a supplier's question (shown in their chat and emailed). */
import { z } from "zod/v4";
import { badRequest, superadminId, unauthorized } from "@/lib/list-uploads/auth";
import { ReplyBody, replyToQuestion } from "@/lib/supplier-help/admin";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const by = await superadminId();
  if (!by) return unauthorized();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return badRequest("Unknown question.");
  const body = ReplyBody.safeParse(await request.json().catch(() => null));
  if (!body.success) return badRequest("Please write a reply.");
  const outcome = await replyToQuestion(id, body.data.reply, by);
  if (!outcome.ok) return Response.json({ error: outcome.error }, { status: outcome.status });
  return Response.json({ emailed: outcome.emailed });
}
