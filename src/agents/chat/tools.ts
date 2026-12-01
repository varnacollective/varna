import { z } from "zod/v4";
import type { ToolSpec } from "@/agents/list/ai/provider";

/**
 * Tools the chat assistant can use. The model only asks for a call: the
 * arguments are checked against the tool's schema here, then the tool runs
 * with the signed-in user's context. Nothing the model writes is trusted.
 *
 *   read     looks things up; changes nothing
 *   action   changes something that can be undone (the user sees Undo)
 *   confirm  can't be undone (sends emails): the tool only prepares it, and
 *            it runs when the user presses Confirm
 */
export type ToolKind = "read" | "action" | "confirm";

/** A problem to tell the model (and so the user) in plain words. */
export class ToolError extends Error {
  override name = "ToolError";
}

export interface ChatTool<C> {
  readonly name: string;
  readonly description: string;
  readonly kind: ToolKind;
  /** JSON Schema of the arguments, for the model. */
  readonly parameters: Record<string, unknown>;
  /** Check the arguments, then run. Throws ToolError for problems to report. */
  call(args: unknown, context: C): Promise<unknown>;
}

export function defineTool<I, C>(tool: {
  name: string;
  description: string;
  kind: ToolKind;
  input: z.ZodType<I>;
  run: (args: I, context: C) => Promise<unknown>;
}): ChatTool<C> {
  return {
    name: tool.name,
    description: tool.description,
    kind: tool.kind,
    parameters: z.toJSONSchema(tool.input, { io: "input" }),
    async call(args, context) {
      const parsed = tool.input.safeParse(args);
      if (!parsed.success) throw new ToolError(`Invalid arguments: ${z.prettifyError(parsed.error)}`);
      return tool.run(parsed.data, context);
    },
  };
}

export function toolSpecs<C>(tools: readonly ChatTool<C>[]): ToolSpec[] {
  return tools.map((t) => ({ name: t.name, description: t.description, parameters: t.parameters }));
}
