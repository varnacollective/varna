/** POST { note }: approves the score as it stands. */
import { z } from "zod/v4";
import { badRequest, superadminId, unauthorized } from "@/lib/list-uploads/auth";
import { approveRun } from "@/lib/scoring-runs/server";

export async function POST(request: Request, { params }: RouteContext<"/api/superadmin/scoring/runs/[id]/approve">) {
  const by = await superadminId();
  if (!by) return unauthorized();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return badRequest("Unknown run.");
  const body = z.strictObject({ note: z.string().max(2000) }).safeParse(await request.json().catch(() => null));
  if (!body.success) return badRequest("The note is too long.");
  const outcome = await approveRun(id, body.data.note, by);
  if (!outcome.ok) return Response.json({ error: outcome.error }, { status: outcome.status });
  return Response.json({ approved: true });
}
