import { describe, expect, it } from "vitest";
import { asText, toSummarise, windowOf, type StoredMessage } from "@/agents/chat/history";
import type { ChatMessage } from "@/agents/list/ai/provider";

const say = (role: ChatMessage["role"], text: string): ChatMessage => ({ role, parts: [{ type: "text", text }] });
const toolCall: ChatMessage = { role: "assistant", parts: [{ type: "tool_call", id: "c", name: "find_hotels", args: { query: "x" } }] };
const toolResult: ChatMessage = { role: "user", parts: [{ type: "tool_result", id: "c", name: "find_hotels", result: { hotels: [] } }] };

const stored = (messages: ChatMessage[]): StoredMessage[] => messages.map((message, i) => ({ seq: i + 1, message }));

describe("windowOf", () => {
  it("keeps everything while the chat is short", () => {
    const all = stored([say("user", "a"), say("assistant", "b")]);
    expect(windowOf(all, 12)).toEqual({ window: all, before: [] });
  });

  it("keeps the last spoken messages and counts tool traffic as part of its turn", () => {
    const all = stored([
      say("user", "1"), say("assistant", "2"),
      say("user", "3"), toolCall, toolResult, say("assistant", "4"),
      say("user", "5"), say("assistant", "6"),
    ]);
    const { window, before } = windowOf(all, 4);
    expect(window.map((m) => m.seq)).toEqual([3, 4, 5, 6, 7, 8]);
    expect(before.map((m) => m.seq)).toEqual([1, 2]);
  });

  it("never starts in the middle of a turn", () => {
    const all = stored([say("user", "1"), toolCall, toolResult, say("assistant", "2"), say("user", "3"), say("assistant", "4")]);
    // A limit of 3 would start at the assistant's "2": move on to the user's "3".
    expect(windowOf(all, 3).window.map((m) => m.seq)).toEqual([5, 6]);
  });
});

describe("summaries", () => {
  it("only summarises what isn't in the summary yet", () => {
    const before = stored([say("user", "1"), say("assistant", "2"), say("user", "3")]);
    expect(toSummarise(before, 2).map((m) => m.seq)).toEqual([3]);
  });

  it("writes tool traffic as text and cuts long results", () => {
    expect(asText(toolCall)).toBe('Assistant used find_hotels {"query":"x"}');
    const long: ChatMessage = { role: "user", parts: [{ type: "tool_result", id: "c", name: "t", result: "x".repeat(50) }] };
    expect(asText(long, 10)).toBe('Result of t: "xxxxxxxxx…');
  });
});
