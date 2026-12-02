import { z } from "zod/v4";
import { badRequest, superadminId, unauthorized } from "@/lib/list-uploads/auth";
import { hotelCodeOf } from "@/lib/list-uploads/hotels";
import { moveUpload } from "@/lib/list-uploads/move-upload";

/** Move a list to another hotel, or to Varna Collective ("none"). */

const Body = z.strictObject({ hotelId: z.string().trim().min(1).max(64) });

export async function POST(request: Request, ctx: RouteContext<"/api/superadmin/list-uploads/[id]/move">) {
  const userId = await superadminId();
  if (!userId) return unauthorized();
  const { id } = await ctx.params;
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return badRequest("Choose a hotel, or Varna Collective.");

  const result = await moveUpload(id, hotelCodeOf(parsed.data.hotelId), userId);
  if (!result.ok) return Response.json({ error: result.error }, { status: result.status });
  return Response.json(result);
}
