import { describe, expect, it } from "vitest";
import type { ChatMessage } from "@/agents/list/ai/provider";

const { mergeUserMessages, dashboardNote } = await import("@/lib/chat/turn");

const user = (text: string): ChatMessage => ({ role: "user", parts: [{ type: "text", text }] });

describe("mergeUserMessages", () => {
  it("joins a dashboard note and the next user message, so turns alternate", () => {
    const note = dashboardNote("12 invitations queued.");
    expect(mergeUserMessages([note, user("thanks, now hotel B")])).toEqual([
      { role: "user", parts: [...note.parts, { type: "text", text: "thanks, now hotel B" }] },
    ]);
  });

  it("never merges tool results", () => {
    const results: ChatMessage = { role: "user", parts: [{ type: "tool_result", id: "c", name: "t", result: 1 }] };
    expect(mergeUserMessages([results, user("next")])).toHaveLength(2);
  });

  it("marks notes as not typed by the user", () => {
    expect(JSON.stringify(dashboardNote("x"))).toContain("not typed by the user");
  });
});
