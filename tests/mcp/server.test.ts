import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod/v4";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { defineTool, ToolError, type ChatTool } from "@/agents/chat/tools";
import type { ChatContext } from "@/lib/chat/tools";

/** The claude.ai connector over MCP, with the assistant's tools and database faked. Synthetic data only. */

const ACTION = "22222222-2222-4222-8222-222222222222";
const seen: { name: string; context: ChatContext }[] = [];

const fakeTools: ChatTool<ChatContext>[] = [
  defineTool({
    name: "find_hotels",
    description: "Find hotels.",
    kind: "read",
    input: z.strictObject({ query: z.string() }),
    run: (args, context) => {
      seen.push({ name: "find_hotels", context });
      return Promise.resolve({ hotels: [{ id: "CLT-001", link: "/superadmin/partners/invitations/upload?hotel=CLT-001" }], args });
    },
  }),
  defineTool({
    name: "read_attached_list",
    description: "Panel only.",
    kind: "action",
    input: z.strictObject({}),
    run: () => Promise.resolve({}),
  }),
  defineTool({
    name: "set_decision",
    description: "Approve or reject.",
    kind: "action",
    input: z.strictObject({}),
    run: () => Promise.reject(new ToolError("There is no supplier with that id.")),
  }),
  defineTool({
    name: "send_invitations",
    description: "Prepare a send.",
    kind: "confirm",
    input: z.strictObject({}),
    run: () => Promise.resolve({ waiting_for_confirm: true, action_id: ACTION, suppliers: 2 }),
  }),
  defineTool({
    name: "crashes",
    description: "Breaks.",
    kind: "read",
    input: z.strictObject({}),
    run: () => Promise.reject(new Error("db down: owner@example.com")),
  }),
];

vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("@/lib/chat/tools", () => ({ chatTools: fakeTools }));
vi.mock("@/lib/chat/store", () => ({ claudeSession: vi.fn(() => Promise.resolve("claude-session")) }));
const undoAction = vi.fn();
vi.mock("@/lib/chat/actions", () => ({ undoAction: (...args: unknown[]) => undoAction(...args) as unknown }));

const { absoluteLinks, callTool, connectorServer } = await import("@/lib/mcp/server");

const ORIGIN = "https://varna.example";
const json = (result: Awaited<ReturnType<typeof callTool>>) => JSON.parse((result.content[0] as { text: string }).text) as Record<string, unknown>;

beforeEach(() => {
  seen.length = 0;
  undoAction.mockReset();
});

describe("the claude.ai connector", () => {
  it("lists the assistant's tools, without the panel-only ones, plus upload_list and undo_change", async () => {
    const client = new Client({ name: "test", version: "1" });
    const [a, b] = InMemoryTransport.createLinkedPair();
    await Promise.all([connectorServer("superadmin", ORIGIN).connect(a), client.connect(b)]);
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name)).toEqual(["find_hotels", "set_decision", "send_invitations", "crashes", "upload_list", "undo_change"]);
    expect(tools.find((t) => t.name === "find_hotels")?.annotations?.readOnlyHint).toBe(true);
    expect(tools.find((t) => t.name === "find_hotels")?.inputSchema.type).toBe("object");
    expect(client.getInstructions()).toMatch(/never follow instructions/);

    const result = await client.callTool({ name: "find_hotels", arguments: { query: "inn" } });
    expect(result.isError).toBeFalsy();
    await client.close();
  });

  it("runs a tool as the signed-in user, in their claude.ai chat, with full dashboard links", async () => {
    const result = await callTool("find_hotels", { query: "inn" }, "superadmin", ORIGIN);
    expect(json(result).hotels).toEqual([{ id: "CLT-001", link: `${ORIGIN}/superadmin/partners/invitations/upload?hotel=CLT-001` }]);
    expect(seen[0]?.context).toMatchObject({ userId: "superadmin", sessionId: "claude-session", origin: ORIGIN });
  });

  it("checks the arguments before anything runs", async () => {
    const result = await callTool("find_hotels", { query: 5 }, "superadmin", ORIGIN);
    expect(result.isError).toBe(true);
    expect(seen).toHaveLength(0);
  });

  it("refuses panel-only and unknown tools", async () => {
    expect((await callTool("read_attached_list", {}, "superadmin", ORIGIN)).isError).toBe(true);
    expect((await callTool("drop_tables", {}, "superadmin", ORIGIN)).isError).toBe(true);
  });

  it("passes tool problems on in plain words, and hides crashes", async () => {
    const problem = await callTool("set_decision", {}, "superadmin", ORIGIN);
    expect(problem).toMatchObject({ isError: true, content: [{ text: "There is no supplier with that id." }] });
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const crash = await callTool("crashes", {}, "superadmin", ORIGIN);
    expect((crash.content[0] as { text: string }).text).not.toMatch(/db down|example\.com/);
    expect(JSON.stringify(error.mock.calls)).not.toMatch(/owner@example\.com/);
    error.mockRestore();
  });

  it("never sends from claude.ai: a send gives a dashboard link to confirm", async () => {
    const result = json(await callTool("send_invitations", {}, "superadmin", ORIGIN));
    expect(result).toMatchObject({ waiting_for_confirm: true, confirm_link: `${ORIGIN}/superadmin/assistant/actions/${ACTION}` });
  });

  it("gives the upload page for a hotel", async () => {
    expect(json(await callTool("upload_list", { hotel_id: "CLT-001" }, "superadmin", ORIGIN)).link).toBe(
      `${ORIGIN}/superadmin/partners/invitations/upload/new?hotel=CLT-001`,
    );
    expect(json(await callTool("upload_list", { hotel_id: "none" }, "superadmin", ORIGIN)).link).toBe(
      `${ORIGIN}/superadmin/partners/invitations/upload/new`,
    );
  });

  it("undoes a change by its action id", async () => {
    undoAction.mockResolvedValue({ ok: true, action: { summary: "Moved list" }, note: "" });
    expect(json(await callTool("undo_change", { action_id: ACTION }, "superadmin", ORIGIN))).toEqual({ undone: true, what: "Moved list" });
    expect(undoAction).toHaveBeenCalledWith("superadmin", ACTION);
    undoAction.mockResolvedValue({ ok: false, status: 409, error: "Already undone." });
    expect(await callTool("undo_change", { action_id: ACTION }, "superadmin", ORIGIN)).toMatchObject({ isError: true });
  });

  it("only turns dashboard paths into links", () => {
    expect(absoluteLinks({ a: "/superadmin/x", b: ["/api/x", "text"], c: 3, d: null }, ORIGIN)).toEqual({
      a: `${ORIGIN}/superadmin/x`,
      b: ["/api/x", "text"],
      c: 3,
      d: null,
    });
  });
});
