/** POST { kind, number, outcome, note }: the reviewer's check of a number or certificate on its public list. */
import { z } from "zod/v4";
import { badRequest, superadminId, unauthorized } from "@/lib/list-uploads/auth";
import { REGISTRY_KINDS, REGISTRY_OUTCOMES } from "@/lib/scoring/registry";
import { saveRegistryCheck } from "@/lib/scoring-runs/server";

const Body = z.strictObject({
  kind: z.enum(REGISTRY_KINDS),
  number: z.string().min(1).max(120),
  outcome: z.enum(REGISTRY_OUTCOMES),
  note: z.string().max(1000).nullable(),
});

export async function POST(request: Request, { params }: RouteContext<"/api/superadmin/scoring/runs/[id]/registry">) {
  const by = await superadminId();
  if (!by) return unauthorized();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return badRequest("Unknown run.");
  const body = Body.safeParse(await request.json().catch(() => null));
  if (!body.success) return badRequest("Choose a result.");
  const outcome = await saveRegistryCheck(id, body.data, by);
  if (!outcome.ok) return Response.json({ error: outcome.error }, { status: outcome.status });
  return Response.json({ saved: true });
}
