import { z } from "zod/v4";
import { badRequest, superadminId, unauthorized } from "@/lib/list-uploads/auth";
import { reminderViews, setRemindersStopped } from "@/lib/reminders/server";
import { summarise, type ReminderSummary } from "@/lib/reminders/schedule";
import { createAdminClient } from "@/utils/supabase/admin";

/** One invitation's reminders: where they stand (GET), stop or restart them (POST). */

const Body = z.strictObject({ stop: z.boolean() });

async function current(id: string): Promise<ReminderSummary> {
  const view = (await reminderViews(createAdminClient(), [id], new Date())).get(id);
  return view ? summarise(view) : { state: "none" };
}

export async function GET(_request: Request, ctx: RouteContext<"/api/superadmin/invitations/[id]/reminders">) {
  if (!(await superadminId())) return unauthorized();
  const { id } = await ctx.params;
  try {
    return Response.json({ reminders: await current(id) });
  } catch (err) {
    console.error("[reminders] Reading failed:", err instanceof Error ? err.message : "unknown error");
    return Response.json({ error: "Couldn't read the reminders." }, { status: 500 });
  }
}

export async function POST(request: Request, ctx: RouteContext<"/api/superadmin/invitations/[id]/reminders">) {
  const userId = await superadminId();
  if (!userId) return unauthorized();
  const { id } = await ctx.params;
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return badRequest("Send { stop: true } or { stop: false }.");

  const result = await setRemindersStopped(createAdminClient(), id, parsed.data.stop, userId);
  if (!result.ok) return Response.json({ error: result.error }, { status: result.status });
  try {
    return Response.json({ reminders: await current(id) });
  } catch {
    return Response.json({ reminders: null });
  }
}
