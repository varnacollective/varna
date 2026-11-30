import "server-only";
import { ApiExecutor } from "@/agents/list/ai/api-executor";
import { GeminiProvider, THINKING_LEVELS, type ThinkingLevel } from "@/agents/list/ai/gemini-provider";
import type { ToolChatProvider } from "@/agents/list/ai/provider";

/**
 * The chat assistant's AI, from the environment:
 *
 *   GEMINI_API_KEY        required
 *   GEMINI_CHAT_MODEL     optional: the model that chats (default GEMINI_MODEL)
 *   GEMINI_CHAT_THINKING  optional: minimal | low | medium | high
 *   GEMINI_RPM            optional: most AI requests per minute (free keys)
 */

export class ChatConfigError extends Error {}

export interface ChatAi {
  provider: ToolChatProvider;
  /** Writes the running summary of long chats. */
  summariser: ApiExecutor;
  model: string;
}

export function chatAi(): ChatAi {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const model = process.env.GEMINI_CHAT_MODEL?.trim() || process.env.GEMINI_MODEL?.trim();
  if (!apiKey || !model) {
    throw new ChatConfigError("The assistant is not set up: GEMINI_API_KEY and GEMINI_CHAT_MODEL (or GEMINI_MODEL) are needed.");
  }
  const level = process.env.GEMINI_CHAT_THINKING?.trim();
  if (level && !(THINKING_LEVELS as readonly string[]).includes(level)) {
    throw new ChatConfigError(`GEMINI_CHAT_THINKING must be one of: ${THINKING_LEVELS.join(", ")}`);
  }
  const rpm = Number(process.env.GEMINI_RPM ?? "");
  const provider = new GeminiProvider({
    apiKey,
    model,
    minIntervalMs: rpm > 0 ? Math.ceil(60_000 / rpm) : 0,
    // A chat waits for its answer: give up sooner than a list reader.
    timeoutMs: 90_000,
    maxRetries: 3,
    ...(level ? { thinkingLevel: level as ThinkingLevel } : {}),
  });
  return { provider, summariser: new ApiExecutor(provider), model };
}
