/** POST { invitationId }: scores a submitted assessment (AI reads the documents and judges). */
import { z } from "zod/v4";
import { badRequest, superadminId, unauthorized } from "@/lib/list-uploads/auth";
import { startRun } from "@/lib/scoring-runs/server";

// Every document is a model call with retries, then the judgements.
export const maxDuration = 300;

const Body = z.strictObject({ invitationId: z.uuid() });

export async function POST(request: Request) {
  const by = await superadminId();
  if (!by) return unauthorized();
  const body = Body.safeParse(await request.json().catch(() => null));
  if (!body.success) return badRequest("Unknown assessment.");
  const outcome = await startRun(body.data.invitationId, by);
  if (!outcome.ok) return Response.json({ error: outcome.error }, { status: outcome.status });
  return Response.json(outcome.value);
}
