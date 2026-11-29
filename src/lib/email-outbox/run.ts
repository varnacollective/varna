import "server-only";
import { randomUUID } from "node:crypto";
import { createAdminClient } from "@/utils/supabase/admin";
import { emailSender, outboxLimits } from "./config";
import { SupabaseOutboxStore } from "./supabase-store";
import { runOutbox, type RunSummary } from "./worker";

/**
 * Start the worker with the real database and mail server. Never throws:
 * a failed run leaves the emails queued for the next one.
 */
export async function sendQueuedEmails(budgetMs: number): Promise<RunSummary | { error: string }> {
  try {
    const summary = await runOutbox({
      store: new SupabaseOutboxStore(createAdminClient()),
      sender: emailSender(),
      ...outboxLimits(),
      budgetMs,
      holder: randomUUID(),
    });
    if (summary.stoppedBy !== "busy") console.info("[email-outbox] Run finished", summary);
    return summary;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    console.error(`[email-outbox] Run failed: ${message}`);
    return { error: message };
  }
}
