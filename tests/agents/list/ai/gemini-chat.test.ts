import { describe, expect, it } from "vitest";
import { GeminiProvider } from "@/agents/list/ai/gemini-provider";
import type { ToolChatRequest } from "@/agents/list/ai/provider";

/** Gemini conversations with tools (function calling), against a fake fetch. */

const request: ToolChatRequest = {
  system: "You help with supplier lists.",
  messages: [
    { role: "user", parts: [{ type: "text", text: "Find hotel Example Inn." }] },
    {
      role: "assistant",
      parts: [{ type: "tool_call", id: "c1", name: "find_hotels", args: { query: "Example" }, signature: "sig-1" }],
    },
    { role: "user", parts: [{ type: "tool_result", id: "c1", name: "find_hotels", result: { hotels: [] } }] },
  ],
  tools: [
    {
      name: "find_hotels",
      description: "Find hotels by name.",
      parameters: { $schema: "https://json-schema.org/draft/2020-12/schema", type: "object", properties: { query: { type: "string" } } },
    },
  ],
  maxOutputTokens: 2000,
};

function fakeFetch(replies: Response[]) {
  const bodies: Record<string, unknown>[] = [];
  const fn: typeof fetch = (_url, init) => {
    bodies.push(JSON.parse(init?.body as string) as Record<string, unknown>);
    const reply = replies.shift();
    return reply ? Promise.resolve(reply) : Promise.reject(new Error("no more replies"));
  };
  return { fetch: fn, bodies };
}

const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });

function answer(parts: unknown[], finishReason = "STOP") {
  return ok({
    candidates: [{ content: { parts }, finishReason }],
    usageMetadata: { promptTokenCount: 50, candidatesTokenCount: 5, thoughtsTokenCount: 3 },
    modelVersion: "gemini-test-001",
  });
}

const provider = (fetchFn: typeof fetch) =>
  new GeminiProvider({ apiKey: "k", model: "gemini-test", fetch: fetchFn, sleep: () => Promise.resolve() });

describe("GeminiProvider.chat", () => {
  it("sends tools, tool calls with their signatures, and tool results", async () => {
    const f = fakeFetch([answer([{ text: "No hotel by that name." }])]);
    await provider(f.fetch).chat(request);
    const body = f.bodies[0];
    expect(body?.tools).toEqual([
      {
        functionDeclarations: [
          {
            name: "find_hotels",
            description: "Find hotels by name.",
            parametersJsonSchema: { type: "object", properties: { query: { type: "string" } } },
          },
        ],
      },
    ]);
    expect(body?.contents).toEqual([
      { role: "user", parts: [{ text: "Find hotel Example Inn." }] },
      { role: "model", parts: [{ functionCall: { name: "find_hotels", args: { query: "Example" } }, thoughtSignature: "sig-1" }] },
      { role: "user", parts: [{ functionResponse: { name: "find_hotels", response: { result: { hotels: [] } } } }] },
    ]);
    expect(body).not.toHaveProperty("generationConfig.responseMimeType");
  });

  it("leaves tools out when there are none", async () => {
    const f = fakeFetch([answer([{ text: "Hi" }])]);
    await provider(f.fetch).chat({ ...request, tools: [] });
    expect(f.bodies[0]).not.toHaveProperty("tools");
  });

  it("returns text and tool calls in order, without thinking parts", async () => {
    const f = fakeFetch([
      answer([
        { text: "thinking…", thought: true },
        { text: "Looking it up." },
        { functionCall: { name: "find_hotels", args: { query: "Inn" } }, thoughtSignature: "sig-2" },
      ]),
    ]);
    const response = await provider(f.fetch).chat(request);
    expect(response.parts).toEqual([
      { type: "text", text: "Looking it up." },
      { type: "tool_call", id: expect.any(String) as string, name: "find_hotels", args: { query: "Inn" }, signature: "sig-2" },
    ]);
    expect(response.model).toBe("gemini-test-001");
    expect(response.usage).toEqual({ inputTokens: 50, outputTokens: 8, thinkingTokens: 3 });
    expect(response.raw).toContain("find_hotels");
  });

  it("asks again after a malformed tool call", async () => {
    const f = fakeFetch([answer([], "MALFORMED_FUNCTION_CALL"), answer([{ text: "Done." }])]);
    const response = await provider(f.fetch).chat(request);
    expect(response.parts).toEqual([{ type: "text", text: "Done." }]);
    expect(f.bodies).toHaveLength(2);
  });

  it("fails when Gemini stops for safety", async () => {
    const f = fakeFetch([answer([], "SAFETY")]);
    await expect(provider(f.fetch).chat(request)).rejects.toThrow("SAFETY");
  });
});
