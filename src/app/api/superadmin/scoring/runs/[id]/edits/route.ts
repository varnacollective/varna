/** PUT { edits }: the reviewer's changes to the proposed inputs. */
import { z } from "zod/v4";
import { badRequest, superadminId, unauthorized } from "@/lib/list-uploads/auth";
import { ScoringEdits } from "@/lib/scoring/assemble";
import { saveEdits } from "@/lib/scoring-runs/server";

export async function PUT(request: Request, { params }: RouteContext<"/api/superadmin/scoring/runs/[id]/edits">) {
  const by = await superadminId();
  if (!by) return unauthorized();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return badRequest("Unknown run.");
  const body = z.strictObject({ edits: ScoringEdits }).safeParse(await request.json().catch(() => null));
  if (!body.success) return badRequest("Those changes aren't valid.");
  const outcome = await saveEdits(id, body.data.edits);
  if (!outcome.ok) return Response.json({ error: outcome.error }, { status: outcome.status });
  return Response.json({ saved: true });
}
