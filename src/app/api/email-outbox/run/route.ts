import { timingSafeEqual } from "node:crypto";
import { after } from "next/server";
import { workerSecret } from "@/lib/email-outbox/config";
import { sendQueuedEmails } from "@/lib/email-outbox/run";
import { queueDueReminders } from "@/lib/reminders/server";
import { cleanupOpenUploads } from "@/lib/supplier-uploads/server";
import { createAdminClient } from "@/utils/supabase/admin";

/**
 * Sends queued emails. Called every minute by the database's scheduled job
 * (pg_cron), with `Authorization: Bearer <EMAIL_WORKER_SECRET>`. Answers at
 * once (the job waits only a few seconds) and sends after the response.
 *
 * A second job calls it every 15 minutes with `{"reminders": true}`: first
 * the reminders that are due are queued, then everything is sent.
 */

export const maxDuration = 60;
const BUDGET_MS = 50_000;

function authorised(request: Request, secret: string): boolean {
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

async function queueReminders(siteUrl: string): Promise<void> {
  try {
    const run = await queueDueReminders(createAdminClient(), new Date(), siteUrl);
    if (!run.closed) console.info("[reminders] Run finished", run);
  } catch (err) {
    console.error("[reminders] Run failed:", err instanceof Error ? err.message : "unknown error");
  }
}

export async function POST(request: Request): Promise<Response> {
  const secret = workerSecret();
  if (!secret) return Response.json({ error: "EMAIL_WORKER_SECRET is not set." }, { status: 503 });
  if (!authorised(request, secret)) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const body = (await request.json().catch(() => null)) as { reminders?: unknown } | null;
  const reminders = body?.reminders === true;
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || process.env.SITE_URL || new URL(request.url).origin;

  after(async () => {
    if (reminders) await queueReminders(siteUrl);
    await sendQueuedEmails(BUDGET_MS);
  });
  // Same every-minute job: delete supplier uploads that were never finished.
  after(async () => {
    try {
      await cleanupOpenUploads();
    } catch (err) {
      console.error("[supplier-uploads] Cleanup failed:", err instanceof Error ? err.message : "unknown error");
    }
  });
  return Response.json({ started: true }, { status: 202 });
}
