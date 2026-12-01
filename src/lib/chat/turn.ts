import "server-only";
import type { ChatMessage } from "@/agents/list/ai/provider";
import { runTurn } from "@/agents/chat/engine";
import { asText, toSummarise, windowOf } from "@/agents/chat/history";
import { ASSISTANT_PROMPT_VERSION, assistantPrompt } from "@/agents/chat/prompts/assistant";
import { summariseTask } from "@/agents/chat/prompts/summarise";
import { maskContacts } from "./mask";
import type { ChatAi } from "./config";
import { addMessage, asStored, listMessages, touchSession, type NewMessage, type SessionState } from "./store";
import { chatTools, type ChatContext } from "./tools";
import type { ChatEvent, ChatMessageRow } from "./types";

/**
 * One turn of a saved chat: save what the user said (or a note from the
 * dashboard), show the model the recent messages plus a summary of older
 * ones, run the assistant with its tools, and save every message as it
 * comes, sending each to the panel.
 */

/** Spoken messages the model sees in full; older ones are summarised. */
export const WINDOW = 12;

export const TOOL_LABELS: Record<string, string> = {
  find_hotels: "Looking up hotels",
  list_lists: "Looking at the lists",
  get_list: "Looking at the list",
  find_suppliers: "Looking up suppliers",
  get_supplier: "Looking at the supplier",
  invitation_status: "Checking invitations",
  list_categories: "Looking up categories",
  missing_emails_excel: "Preparing the missing-emails Excel",
  create_hotel: "Creating the hotel",
  move_list: "Moving the list",
  add_supplier: "Adding the supplier",
  update_supplier: "Updating the supplier",
  set_decision: "Updating decisions",
  read_attached_list: "Starting to read the list",
  apply_returned_emails: "Adding the returned emails",
  compare_list: "Comparing with the saved suppliers",
  apply_list_updates: "Applying the updates",
  send_invitations: "Preparing invitations",
};

export interface TurnInput {
  session: SessionState;
  ai: ChatAi;
  context: Omit<ChatContext, "onAction">;
  /** What starts the turn: the user's message, or a note from the dashboard. */
  first: NewMessage;
  emit: (event: ChatEvent) => void;
  today: string;
}

export async function chatTurn({ session, ai, context, first, emit, today }: TurnInput): Promise<void> {
  const rows = await listMessages(session.id);
  let seq = rows.at(-1)?.seq ?? 0;
  const save = async (m: NewMessage): Promise<ChatMessageRow> => {
    seq += 1;
    const row = await addMessage(session.id, seq, m);
    emit({ type: "message", message: row });
    return row;
  };
  rows.push(await save(first));

  const stored = asStored(rows);
  const { window, before } = windowOf(stored, WINDOW);
  const summary = await updateSummary(ai, session, toSummarise(before, session.summary_upto));

  const turn = await runTurn({
    provider: ai.provider,
    system: assistantPrompt({ today, summary }),
    history: mergeUserMessages(window.map((m) => m.message)),
    tools: chatTools,
    context: { ...context, onAction: (action) => emit({ type: "action", action }) },
    onMessage: async (m) => {
      await save({ message: m.message, model: m.model, usage: m.usage, raw: m.raw, promptVersion: ASSISTANT_PROMPT_VERSION });
    },
    onTool: (name) => emit({ type: "tool", label: TOOL_LABELS[name] ?? "Working" }),
    onToolCrash: (name, error) => {
      console.error(`[chat] Tool ${name} failed:`, maskContacts(error instanceof Error ? error.message : String(error)));
    },
  });
  await touchSession(session.id);
  if (turn.end === "provider_error") {
    console.error("[chat] The AI could not be reached:", maskContacts(turn.error ?? ""));
    emit({ type: "error", message: "The assistant couldn't be reached just now. Try again in a moment." });
  }
}

/**
 * Fold messages that left the window into the running summary. If that
 * fails, the old summary stays: the chat goes on, it just remembers less.
 */
async function updateSummary(ai: ChatAi, session: SessionState, fresh: readonly { seq: number; message: ChatMessage }[]): Promise<string> {
  const last = fresh.at(-1);
  if (!last) return session.summary;
  const result = await ai.summariser.run(summariseTask(session.summary, fresh.map((m) => asText(m.message)).join("\n")));
  if (!result.ok) {
    console.warn("[chat] Summary not updated:", result.message);
    return session.summary;
  }
  await touchSession(session.id, { summary: result.output.summary, summary_upto: last.seq });
  return result.output.summary;
}

/**
 * Two user messages in a row (a dashboard note, then what the user typed)
 * become one, so the conversation always alternates.
 */
export function mergeUserMessages(messages: readonly ChatMessage[]): ChatMessage[] {
  const out: ChatMessage[] = [];
  for (const m of messages) {
    const prev = out.at(-1);
    const isResults = (x: ChatMessage) => x.parts.some((p) => p.type === "tool_result");
    if (prev && prev.role === "user" && m.role === "user" && !isResults(prev) && !isResults(m)) {
      out[out.length - 1] = { role: "user", parts: [...prev.parts, ...m.parts] };
    } else {
      out.push(m);
    }
  }
  return out;
}

/** A note from the dashboard, as the model reads it. */
export function dashboardNote(text: string): ChatMessage {
  return { role: "user", parts: [{ type: "text", text: `[Note from the dashboard, not typed by the user] ${text}` }] };
}
