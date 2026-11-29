import { z } from "zod/v4";
import { outboxLimits } from "@/lib/email-outbox/config";
import { outboxProgress } from "@/lib/email-outbox/status";
import { badRequest, superadminId, unauthorized } from "@/lib/list-uploads/auth";
import { createAdminClient } from "@/utils/supabase/admin";

/** Where each invitation's email is (queued, sent, failed…), for the progress screen. */

const Body = z.strictObject({
  invitationIds: z.array(z.uuid()).min(1).max(1000),
});

export async function POST(request: Request) {
  if (!(await superadminId())) return unauthorized();
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return badRequest(parsed.error.issues[0]?.message ?? "Invalid request");

  const progress = await outboxProgress(createAdminClient(), parsed.data.invitationIds, outboxLimits());
  return Response.json(progress);
}
