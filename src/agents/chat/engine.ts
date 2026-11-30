import type { ChatMessage, ChatPart, LLMUsage, ToolChatProvider } from "@/agents/list/ai/provider";
import { ToolError, toolSpecs, type ChatTool } from "./tools";

/**
 * One turn of the chat: the model answers, asking for tools as it needs
 * them; each call is checked and run, its result goes back to the model, and
 * so on until the model replies without asking for a tool. A step limit
 * stops a model that keeps calling tools.
 */

export interface TurnMessage {
  message: ChatMessage;
  /** Set on the model's own messages. */
  model?: string;
  usage?: LLMUsage;
  /** The provider's answer exactly as returned (evidence). */
  raw?: string;
}

export interface TurnOptions<C> {
  provider: ToolChatProvider;
  system: string;
  /** The conversation the model sees, ending with the new user message. */
  history: readonly ChatMessage[];
  tools: readonly ChatTool<C>[];
  context: C;
  /** Most model calls in one turn. */
  maxSteps?: number;
  maxOutputTokens?: number;
  /** Called with each new message as soon as it exists (to save and show it). */
  onMessage?: (message: TurnMessage) => Promise<void> | void;
  /** Called before a tool runs (to show "Looking up hotels…"). */
  onTool?: (name: string) => void;
  /** Logs a tool's unexpected failure; the model only hears that it failed. */
  onToolCrash?: (name: string, error: unknown) => void;
}

export type TurnEnd = "answered" | "step_limit" | "provider_error";

export interface TurnResult {
  messages: TurnMessage[];
  end: TurnEnd;
  error?: string;
}

export const STEP_LIMIT_TEXT =
  "I stopped there: that took more steps than I'm allowed in one go. Tell me if I should carry on.";
export const EMPTY_ANSWER_TEXT = "I couldn't come up with an answer. Could you say that another way?";

export async function runTurn<C>(options: TurnOptions<C>): Promise<TurnResult> {
  const { provider, system, tools } = options;
  const maxSteps = options.maxSteps ?? 8;
  const byName = new Map(tools.map((t) => [t.name, t]));
  const specs = toolSpecs(tools);
  const conversation: ChatMessage[] = [...options.history];
  const added: TurnMessage[] = [];

  const add = async (message: TurnMessage) => {
    conversation.push(message.message);
    added.push(message);
    await options.onMessage?.(message);
  };

  for (let step = 0; step < maxSteps; step++) {
    let response;
    try {
      response = await provider.chat({
        system,
        messages: conversation,
        tools: specs,
        maxOutputTokens: options.maxOutputTokens ?? 4096,
      });
    } catch (error) {
      return { messages: added, end: "provider_error", error: error instanceof Error ? error.message : String(error) };
    }

    const parts: ChatPart[] = response.parts.length > 0 ? response.parts : [{ type: "text", text: EMPTY_ANSWER_TEXT }];
    await add({ message: { role: "assistant", parts }, model: response.model, usage: response.usage, raw: response.raw });

    const calls = parts.filter((p): p is Extract<ChatPart, { type: "tool_call" }> => p.type === "tool_call");
    if (calls.length === 0) return { messages: added, end: "answered" };

    const results: ChatPart[] = [];
    // One at a time, in the order asked: a later call may depend on an earlier one.
    for (const call of calls) {
      results.push({ type: "tool_result", id: call.id, name: call.name, result: await runTool(byName, call, options) });
    }
    await add({ message: { role: "user", parts: results } });
  }

  await add({ message: { role: "assistant", parts: [{ type: "text", text: STEP_LIMIT_TEXT }] } });
  return { messages: added, end: "step_limit" };
}

async function runTool<C>(
  byName: ReadonlyMap<string, ChatTool<C>>,
  call: { name: string; args: unknown },
  options: TurnOptions<C>,
): Promise<unknown> {
  const tool = byName.get(call.name);
  if (!tool) return { error: `There is no tool called "${call.name}".` };
  options.onTool?.(call.name);
  try {
    return await tool.call(call.args, options.context);
  } catch (error) {
    if (error instanceof ToolError) return { error: error.message };
    options.onToolCrash?.(call.name, error);
    return { error: "That didn't work because of a problem on our side. Tell the user it failed; don't retry it more than once." };
  }
}
