import { after } from "next/server";
import { z } from "zod/v4";
import { sendQueuedEmails } from "@/lib/email-outbox/run";
import { badRequest, superadminId, unauthorized } from "@/lib/list-uploads/auth";
import { inviteSupplier } from "@/lib/list-uploads/invite";

/**
 * Preview or send the invitation for one approved supplier. "send" queues
 * the email and starts the outbox worker after the response, so the page
 * doesn't wait for the email and can be closed.
 */

/** Room for the worker that starts after the response. */
export const maxDuration = 300;
const WORKER_BUDGET_MS = 280_000;

const Body = z.strictObject({
  supplierId: z.uuid(),
  action: z.enum(["preview", "send"]),
});

export async function POST(request: Request, ctx: RouteContext<"/api/superadmin/list-uploads/[id]/invite">) {
  const userId = await superadminId();
  if (!userId) return unauthorized();
  const { id } = await ctx.params;

  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return badRequest(parsed.error.issues[0]?.message ?? "Invalid request");
  const { supplierId, action } = parsed.data;

  const outcome = await inviteSupplier(id, supplierId, action, { userId, origin: new URL(request.url).origin });
  if (!outcome.ok) return Response.json(outcome.body, { status: outcome.status });
  if (action === "send") after(() => sendQueuedEmails(WORKER_BUDGET_MS));
  return Response.json(outcome.body);
}
