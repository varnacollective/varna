/** PUT { hotelId, monthlyUsd }: a hotel's own monthly AI budget; null goes back to the default. */
import { badRequest, superadminId, unauthorized } from "@/lib/list-uploads/auth";
import { BudgetBody, saveBudget } from "@/lib/supplier-help/admin";

export async function PUT(request: Request) {
  if (!(await superadminId())) return unauthorized();
  const body = BudgetBody.safeParse(await request.json().catch(() => null));
  if (!body.success) return badRequest("Choose a hotel and an amount.");
  const error = await saveBudget(body.data.hotelId, body.data.monthlyUsd);
  if (error) return Response.json({ error }, { status: 500 });
  return Response.json({ saved: true });
}
