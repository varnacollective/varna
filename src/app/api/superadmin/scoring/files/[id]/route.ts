/** GET: opens a supplier's uploaded file (a five-minute link). */
import { z } from "zod/v4";
import { badRequest, superadminId, unauthorized } from "@/lib/list-uploads/auth";
import { fileLink } from "@/lib/scoring-runs/server";

export async function GET(_request: Request, { params }: RouteContext<"/api/superadmin/scoring/files/[id]">) {
  if (!(await superadminId())) return unauthorized();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return badRequest("Unknown file.");
  const url = await fileLink(id);
  if (!url) return Response.json({ error: "This file is no longer stored." }, { status: 404 });
  return Response.redirect(url, 302);
}
