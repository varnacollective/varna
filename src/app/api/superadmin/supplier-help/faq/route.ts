/** POST: add an FAQ entry (for all hotels, or one hotel). */
import { badRequest, superadminId, unauthorized } from "@/lib/list-uploads/auth";
import { FaqBody, saveFaq } from "@/lib/supplier-help/admin";

export async function POST(request: Request) {
  const by = await superadminId();
  if (!by) return unauthorized();
  const body = FaqBody.safeParse(await request.json().catch(() => null));
  if (!body.success) return badRequest(body.error.issues[0]?.message ?? "Please fill in the question and answer.");
  const error = await saveFaq(null, body.data, by);
  if (error) return Response.json({ error }, { status: 500 });
  return Response.json({ saved: true });
}
