import { timingSafeEqual } from "node:crypto";
import { after } from "next/server";
import { workerSecret } from "@/lib/email-outbox/config";
import { sendQueuedEmails } from "@/lib/email-outbox/run";
import { cleanupOpenUploads } from "@/lib/supplier-uploads/server";

/**
 * Sends queued emails. Called every minute by the database's scheduled job
 * (pg_cron), with `Authorization: Bearer <EMAIL_WORKER_SECRET>`. Answers at
 * once (the job waits only a few seconds) and sends after the response.
 */

export const maxDuration = 60;
const BUDGET_MS = 50_000;

function authorised(request: Request, secret: string): boolean {
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export function POST(request: Request): Response {
  const secret = workerSecret();
  if (!secret) return Response.json({ error: "EMAIL_WORKER_SECRET is not set." }, { status: 503 });
  if (!authorised(request, secret)) return Response.json({ error: "Unauthorized" }, { status: 401 });

  after(() => sendQueuedEmails(BUDGET_MS));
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
