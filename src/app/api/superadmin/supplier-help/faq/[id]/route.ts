/** PUT: change an FAQ entry. DELETE: remove it. */
import { z } from "zod/v4";
import { badRequest, superadminId, unauthorized } from "@/lib/list-uploads/auth";
import { deleteFaq, FaqBody, saveFaq } from "@/lib/supplier-help/admin";

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const by = await superadminId();
  if (!by) return unauthorized();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return badRequest("Unknown entry.");
  const body = FaqBody.safeParse(await request.json().catch(() => null));
  if (!body.success) return badRequest(body.error.issues[0]?.message ?? "Please fill in the question and answer.");
  const error = await saveFaq(id, body.data, by);
  if (error) return Response.json({ error }, { status: 500 });
  return Response.json({ saved: true });
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await superadminId())) return unauthorized();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return badRequest("Unknown entry.");
  const error = await deleteFaq(id);
  if (error) return Response.json({ error }, { status: 500 });
  return Response.json({ deleted: true });
}
