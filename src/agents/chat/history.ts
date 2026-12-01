import type { ChatMessage, ChatPart } from "@/agents/list/ai/provider";

/**
 * What the model sees of a long chat: the last few messages in full, and a
 * running summary of everything before them. A window always starts at a
 * message the user typed, so a tool call is never cut off from its result.
 */

export interface StoredMessage {
  /** Order in the chat (1, 2, 3…). */
  seq: number;
  message: ChatMessage;
}

/** Messages the user typed or the assistant wrote (not bare tool traffic). */
export function isSpoken(m: ChatMessage): boolean {
  return m.parts.some((p) => p.type === "text");
}

/** A message that starts a turn: from the user, with text. */
function startsTurn(m: ChatMessage): boolean {
  return m.role === "user" && isSpoken(m);
}

/**
 * The last `limit` spoken messages, extended back to the start of their
 * turn (and any tool traffic inside it). `before` is everything older.
 */
export function windowOf(
  messages: readonly StoredMessage[],
  limit: number,
): { window: StoredMessage[]; before: StoredMessage[] } {
  let spoken = 0;
  let start = messages.length;
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (!m) continue;
    if (isSpoken(m.message)) spoken += 1;
    if (spoken > limit) break;
    start = i;
  }
  // Never start in the middle of a turn.
  while (start < messages.length) {
    const m = messages[start];
    if (m && startsTurn(m.message)) break;
    start += 1;
  }
  return { window: messages.slice(start), before: messages.slice(0, start) };
}

/** Messages that have left the window but are not in the summary yet. */
export function toSummarise(before: readonly StoredMessage[], summaryUpTo: number): StoredMessage[] {
  return before.filter((m) => m.seq > summaryUpTo);
}

/** A message as plain text for the summariser. Long tool results are cut. */
export function asText(m: ChatMessage, maxResult = 600): string {
  const who = m.role === "user" ? "User" : "Assistant";
  return m.parts.map((p) => partText(who, p, maxResult)).join("\n");
}

function partText(who: string, p: ChatPart, maxResult: number): string {
  switch (p.type) {
    case "text":
      return `${who}: ${p.text}`;
    case "tool_call":
      return `Assistant used ${p.name} ${JSON.stringify(p.args)}`;
    case "tool_result": {
      const text = p.result === undefined ? "" : JSON.stringify(p.result);
      return `Result of ${p.name}: ${text.length > maxResult ? `${text.slice(0, maxResult)}…` : text}`;
    }
  }
}
