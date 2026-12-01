import type { ChatTool } from "@/agents/chat/tools";
import { actionTools } from "./actions";
import type { ChatContext } from "./context";
import { readTools } from "./read";

/** Every tool the assistant has. */
export const chatTools: ChatTool<ChatContext>[] = [...readTools, ...actionTools];

export type { ChatContext } from "./context";
