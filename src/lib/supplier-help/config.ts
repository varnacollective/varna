import "server-only";
import { after } from "next/server";
import { ApiExecutor } from "@/agents/list/ai/api-executor";
import { GeminiProvider, THINKING_LEVELS, type ThinkingLevel } from "@/agents/list/ai/gemini-provider";
import type { AiExecutor } from "@/agents/list/ai/task";
import type { HelpDeps, TeamNotifier } from "@/agents/support/help";
import { emailSender } from "@/lib/email-outbox/config";
import { maskEmail } from "@/lib/email-outbox/mask";
import { createAdminClient } from "@/utils/supabase/admin";
import { teamQuestionEmail } from "./emails";
import { SupabaseHelpStore } from "./store";

/**
 * The help chat's AI, from the environment (same settings as the assistant):
 *   GEMINI_API_KEY, GEMINI_CHAT_MODEL (or GEMINI_MODEL), GEMINI_CHAT_THINKING.
 * Null when not set up: questions then go to the team.
 */
export function helpExecutor(): AiExecutor | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const model = process.env.GEMINI_CHAT_MODEL?.trim() || process.env.GEMINI_MODEL?.trim();
  if (!apiKey || !model) return null;
  const level = process.env.GEMINI_CHAT_THINKING?.trim();
  const thinking = level && (THINKING_LEVELS as readonly string[]).includes(level) ? (level as ThinkingLevel) : undefined;
  const provider = new GeminiProvider({
    apiKey,
    model,
    minIntervalMs: 0,
    // A supplier is waiting: give up quickly and hand the question to the team.
    timeoutMs: 45_000,
    maxRetries: 1,
    ...(thinking ? { thinkingLevel: thinking } : {}),
  });
  // Two tries at most: the second only if our checks refuse the first answer.
  return new ApiExecutor(provider, { maxAttempts: 2 });
}

export function siteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL || process.env.SITE_URL || "").replace(/\/+$/, "");
}

/** Emails the team after the supplier has had their reply. */
class EmailTeamNotifier implements TeamNotifier {
  questionWaiting: TeamNotifier["questionWaiting"] = (to, asker, question, reason) => {
    after(async () => {
      const db = createAdminClient();
      let hotelName = "Varna Collective";
      if (asker.clientId) {
        const { data } = await db
          .from("client_master")
          .select("client_name")
          .eq("client_id", asker.clientId)
          .maybeSingle<{ client_name: string | null }>();
        hotelName = data?.client_name ?? asker.clientId;
      }
      const email = teamQuestionEmail({
        enterpriseName: asker.enterpriseName,
        hotelName,
        question: question.question,
        reason,
        answerUrl: `${siteUrl()}/superadmin/partners/help?question=${question.id}`,
      });
      const sender = emailSender();
      for (const address of to) {
        const result = await sender.send({ to: address, ...email });
        if (!result.ok) console.error(`[supplier-help] Team email to ${maskEmail(address)} failed: ${result.kind}`);
      }
    });
    return Promise.resolve();
  };
}

export function helpStore(): SupabaseHelpStore {
  return new SupabaseHelpStore(createAdminClient());
}

export function helpDeps(): HelpDeps & { store: SupabaseHelpStore } {
  return { store: helpStore(), notifier: new EmailTeamNotifier(), executor: helpExecutor() };
}
