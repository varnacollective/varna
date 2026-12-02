/** PUT: the help chat's settings (AI switch, who is emailed, limits, budgets, prices). */
import { badRequest, superadminId, unauthorized } from "@/lib/list-uploads/auth";
import { saveSettings, SettingsBody } from "@/lib/supplier-help/admin";

export async function PUT(request: Request) {
  const by = await superadminId();
  if (!by) return unauthorized();
  const body = SettingsBody.safeParse(await request.json().catch(() => null));
  if (!body.success) {
    const issue = body.error.issues[0];
    return badRequest(issue ? `${issue.path.join(".")}: ${issue.message}` : "Invalid settings.");
  }
  const error = await saveSettings(body.data, by);
  if (error) return Response.json({ error }, { status: 500 });
  return Response.json({ saved: true });
}
