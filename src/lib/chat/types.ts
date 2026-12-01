import type { ChatPart } from "@/agents/list/ai/provider";

/** Shapes shared by the chat panel and its API. */

export interface ChatSessionRow {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
}

export interface ChatMessageRow {
  id: string;
  seq: number;
  role: "user" | "assistant";
  /** "event": a note from the dashboard, not typed by the user. */
  kind: "message" | "event";
  parts: ChatPart[];
  attachments: MessageAttachment[];
  created_at: string;
}

/** A file attached to a message, and what it looks like to code (not the AI). */
export interface MessageAttachment {
  id: string;
  file_name: string;
  size_bytes: number;
  kind: "list" | "returned_emails";
}

export type ActionStatus = "proposed" | "done" | "undone" | "cancelled" | "failed";

export interface ChatActionRow {
  id: string;
  tool: string;
  status: ActionStatus;
  summary: string;
  /** Whether Undo is offered (done, with something to undo). */
  undoable: boolean;
  result: unknown;
  created_at: string;
}

export interface ChatAttachmentRow {
  id: string;
  file_name: string;
  size_bytes: number;
}

/** Streamed by the message route, one JSON object per line. */
export type ChatEvent =
  | { type: "message"; message: ChatMessageRow }
  | { type: "action"; action: ChatActionRow }
  | { type: "tool"; label: string }
  | { type: "session"; session: ChatSessionRow }
  | { type: "error"; message: string }
  | { type: "done" };
