"use client";

import { useState } from "react";
import { Eye, Info, Paperclip } from "lucide-react";
import FilePreview, { type PreviewTarget } from "@/components/ListUpload/FilePreview";
import type { ChatPart } from "@/agents/list/ai/provider";
import type { ChatActionRow, ChatMessageRow } from "@/lib/chat/types";
import ActionCard from "./ActionCard";
import { noteText } from "./dates";
import Markdown from "./Markdown";
import ReadingCard from "./ReadingCard";

interface Props {
  messages: ChatMessageRow[];
  actions: Map<string, ChatActionRow>;
  onAct: (actionId: string, what: "confirm" | "cancel" | "undo") => Promise<void>;
  onListRead: (listId: string) => void;
}

/** New messages fade and rise in once, on the GPU; nothing moves for reduced motion. */
const ENTER =
  "transition-[opacity,transform] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] starting:translate-y-1.5 starting:opacity-0 motion-reduce:transition-none";

/** Fetches a file attached in the chat (for FilePreview). */
function attachedFile(id: string): () => Promise<Blob> {
  return async () => {
    const link = await fetch(`/api/superadmin/chat/attachments/${id}`);
    if (!link.ok) {
      const body = (await link.json().catch(() => null)) as { error?: string } | null;
      throw new Error(body?.error ?? "The file could not be opened.");
    }
    const { url } = (await link.json()) as { url: string };
    const file = await fetch(url);
    if (!file.ok) throw new Error("The file could not be downloaded.");
    return file.blob();
  };
}

const textOf = (parts: ChatPart[]) =>
  parts.flatMap((p) => (p.type === "text" ? [p.text] : [])).join("\n").trim();

/** What a tool result shows: the list being read, or the action card. */
function resultCard(part: Extract<ChatPart, { type: "tool_result" }>): { listId: string } | { actionId: string } | null {
  const result = part.result as { list_id?: unknown; action_id?: unknown; started?: unknown } | null;
  if (part.name === "read_attached_list" && typeof result?.list_id === "string") return { listId: result.list_id };
  if (typeof result?.action_id === "string") return { actionId: result.action_id };
  return null;
}

export default function Messages({ messages, actions, onAct, onListRead }: Props) {
  const [preview, setPreview] = useState<PreviewTarget | null>(null);
  return (
    <>
      {preview && <FilePreview {...preview} onClose={() => setPreview(null)} />}
      {messages.map((m) => {
        if (m.kind === "event") {
          return (
            <p key={m.id} className={`${ENTER} flex items-start gap-1.5 self-center px-2 text-center text-[12px] text-[var(--sa-muted)]`}>
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
              <span>{noteText(textOf(m.parts))}</span>
            </p>
          );
        }
        if (m.role === "user") {
          const results = m.parts.filter((p) => p.type === "tool_result");
          if (results.length > 0) {
            const cards = results.flatMap((p) => {
              const card = resultCard(p);
              return card ? [{ id: p.id, card }] : [];
            });
            if (cards.length === 0) return null;
            return (
              <div key={m.id} className={`${ENTER} flex flex-col gap-2`}>
                {cards.map(({ id, card }) => {
                  if ("listId" in card) return <ReadingCard key={id} listId={card.listId} onFinished={onListRead} />;
                  const action = actions.get(card.actionId);
                  return action ? <ActionCard key={id} action={action} onAct={(what) => onAct(action.id, what)} /> : null;
                })}
              </div>
            );
          }
          const text = textOf(m.parts);
          return (
            <div key={m.id} className={`${ENTER} flex max-w-[85%] flex-col gap-1.5 self-end rounded-[var(--sa-radius-md)] bg-[var(--sa-accent-tint)] px-3 py-2 text-[13px] text-[var(--sa-ink)]`}>
              {text && <p className="whitespace-pre-wrap break-words">{text}</p>}
              {m.attachments.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => setPreview({ name: a.file_name, load: attachedFile(a.id) })}
                  aria-label={`Preview ${a.file_name}`}
                  className="group/file inline-flex max-w-full cursor-pointer items-center gap-1.5 rounded-[var(--sa-radius-sm)] bg-[var(--sa-white)]/60 px-2 py-1 text-left text-[12px] text-[var(--sa-ink-2)] hover:bg-[var(--sa-white)] hover:text-[var(--sa-ink)]"
                >
                  <Paperclip className="h-3.5 w-3.5 shrink-0" aria-hidden />
                  <span className="truncate">{a.file_name}</span>
                  <Eye className="ml-auto h-3.5 w-3.5 shrink-0 text-[var(--sa-accent)] opacity-70 group-hover/file:opacity-100" aria-hidden />
                </button>
              ))}
            </div>
          );
        }
        const text = textOf(m.parts);
        if (!text) return null;
        return (
          <div key={m.id} className={`${ENTER} max-w-[92%] self-start break-words text-[13px] leading-relaxed text-[var(--sa-ink)]`}>
            <Markdown text={text} />
          </div>
        );
      })}
    </>
  );
}
