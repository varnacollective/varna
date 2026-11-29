import { timingSafeEqual } from "node:crypto";
import { workerSecret } from "@/lib/email-outbox/config";
import { sendQueuedEmails } from "@/lib/email-outbox/run";

/**
 * Sends queued emails. Called every minute by the database's scheduled job
 * (pg_cron), with `Authorization: Bearer <EMAIL_WORKER_SECRET>`.
 */

export const maxDuration = 60;
const BUDGET_MS = 50_000;

function authorised(request: Request, secret: string): boolean {
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export async function POST(request: Request) {
  const secret = workerSecret();
  if (!secret) return Response.json({ error: "EMAIL_WORKER_SECRET is not set." }, { status: 503 });
  if (!authorised(request, secret)) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const result = await sendQueuedEmails(BUDGET_MS);
  return Response.json(result, { status: "error" in result ? 500 : 200 });
}
