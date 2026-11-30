import { superadminId, unauthorized } from "@/lib/list-uploads/auth";
import { listSummary } from "@/lib/chat/tools/read";

/** A list's reading status and counts, polled by the chat panel while it is read. */
export async function GET(_request: Request, ctx: RouteContext<"/api/superadmin/chat/lists/[id]">) {
  if (!(await superadminId())) return unauthorized();
  const { id } = await ctx.params;
  const list = await listSummary(id);
  if (!list) return Response.json({ error: "List not found." }, { status: 404 });
  return Response.json({ status: list.status, suppliers: list.suppliers, files: list.files, hotel: list.hotel, link: list.link });
}
