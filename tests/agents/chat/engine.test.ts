import { describe, expect, it, vi } from "vitest";
import { z } from "zod/v4";
import { EMPTY_ANSWER_TEXT, runTurn, STEP_LIMIT_TEXT } from "@/agents/chat/engine";
import { defineTool, ToolError } from "@/agents/chat/tools";
import { MockChatProvider } from "@/agents/list/ai/mock-provider";
import type { ChatMessage, ChatPart } from "@/agents/list/ai/provider";

interface Ctx {
  userId: string;
}

const findHotels = vi.fn((args: { query: string }, ctx: Ctx) =>
  Promise.resolve({ hotels: [{ id: "CLT-001", name: `${args.query} Inn` }], by: ctx.userId }),
);
const tools = [
  defineTool({
    name: "find_hotels",
    description: "Find hotels by name.",
    kind: "read",
    input: z.strictObject({ query: z.string().min(1) }),
    run: findHotels,
  }),
  defineTool({
    name: "refuse",
    description: "Always refuses.",
    kind: "action",
    input: z.strictObject({}),
    run: () => Promise.reject(new ToolError("That hotel has invited suppliers.")),
  }),
  defineTool({
    name: "crash",
    description: "Breaks.",
    kind: "action",
    input: z.strictObject({}),
    run: () => Promise.reject(new Error("db down: secret detail")),
  }),
];

const user = (text: string): ChatMessage => ({ role: "user", parts: [{ type: "text", text }] });
const call = (name: string, args: unknown, id = "c1"): ChatPart => ({ type: "tool_call", id, name, args });
const text = (t: string): ChatPart => ({ type: "text", text: t });

function run(provider: MockChatProvider, extra: { maxSteps?: number; onToolCrash?: (n: string, e: unknown) => void } = {}) {
  return runTurn({ provider, system: "sys", history: [user("Find Example")], tools, context: { userId: "admin-1" }, ...extra });
}

const resultOf = (messages: { message: ChatMessage }[], i: number) => messages[i]?.message.parts[0];

describe("runTurn", () => {
  it("answers straight away when no tool is needed", async () => {
    const provider = new MockChatProvider([[text("Hello!")]]);
    const turn = await run(provider);
    expect(turn.end).toBe("answered");
    expect(turn.messages.map((m) => m.message)).toEqual([{ role: "assistant", parts: [text("Hello!")] }]);
    expect(provider.requests[0]?.tools.map((t) => t.name)).toEqual(["find_hotels", "refuse", "crash"]);
  });

  it("runs a tool with checked arguments and the user's context, then sends the result back", async () => {
    const provider = new MockChatProvider([[call("find_hotels", { query: "Example" })], [text("Found Example Inn.")]]);
    const turn = await run(provider);
    expect(findHotels).toHaveBeenCalledWith({ query: "Example" }, { userId: "admin-1" });
    expect(turn.messages.map((m) => m.message.role)).toEqual(["assistant", "user", "assistant"]);
    expect(resultOf(turn.messages, 1)).toEqual({
      type: "tool_result",
      id: "c1",
      name: "find_hotels",
      result: { hotels: [{ id: "CLT-001", name: "Example Inn" }], by: "admin-1" },
    });
    // The second model call sees the call and its result.
    expect(provider.requests[1]?.messages).toHaveLength(3);
    expect(turn.messages[0]?.model).toBe("mock-model");
  });

  it("never runs a tool with arguments that don't fit its schema", async () => {
    findHotels.mockClear();
    const provider = new MockChatProvider([[call("find_hotels", { query: "", extra: 1 })], [text("Sorry.")]]);
    const turn = await run(provider);
    expect(findHotels).not.toHaveBeenCalled();
    expect(JSON.stringify(resultOf(turn.messages, 1))).toContain("Invalid arguments");
  });

  it("tells the model when a tool doesn't exist", async () => {
    const provider = new MockChatProvider([[call("delete_everything", {})], [text("I can't.")]]);
    const turn = await run(provider);
    expect(resultOf(turn.messages, 1)).toMatchObject({ result: { error: 'There is no tool called "delete_everything".' } });
  });

  it("passes a tool's own refusal on, but hides unexpected errors", async () => {
    const crashes: string[] = [];
    const provider = new MockChatProvider([[call("refuse", {}, "a"), call("crash", {}, "b")], [text("Both failed.")]]);
    const turn = await run(provider, { onToolCrash: (name) => crashes.push(name) });
    const parts = turn.messages[1]?.message.parts ?? [];
    expect(parts[0]).toMatchObject({ id: "a", result: { error: "That hotel has invited suppliers." } });
    expect(JSON.stringify(parts[1])).not.toContain("secret detail");
    expect(crashes).toEqual(["crash"]);
  });

  it("stops a model that keeps calling tools", async () => {
    const provider = new MockChatProvider(() => [call("find_hotels", { query: "x" })]);
    const turn = await run(provider, { maxSteps: 3 });
    expect(turn.end).toBe("step_limit");
    expect(provider.requests).toHaveLength(3);
    expect(turn.messages.at(-1)?.message.parts).toEqual([text(STEP_LIMIT_TEXT)]);
  });

  it("replaces an empty answer with a plain message", async () => {
    const turn = await run(new MockChatProvider([[]]));
    expect(turn.messages[0]?.message.parts).toEqual([text(EMPTY_ANSWER_TEXT)]);
  });

  it("reports a provider failure without inventing an answer", async () => {
    const turn = await run(new MockChatProvider([new Error("quota")]));
    expect(turn).toEqual({ messages: [], end: "provider_error", error: "quota" });
  });

  it("hands each message over as soon as it exists", async () => {
    const seen: string[] = [];
    const provider = new MockChatProvider([[call("find_hotels", { query: "x" })], [text("ok")]]);
    await runTurn({
      provider,
      system: "s",
      history: [user("hi")],
      tools,
      context: { userId: "u" },
      onMessage: (m) => {
        seen.push(m.message.role);
      },
      onTool: (name) => seen.push(`tool:${name}`),
    });
    expect(seen).toEqual(["assistant", "tool:find_hotels", "user", "assistant"]);
  });
});
