"use client";

import { Info, Paperclip } from "lucide-react";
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
  return (
    <>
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
                <span key={a.id} className="inline-flex items-center gap-1.5 text-[12px] text-[var(--sa-ink-2)]">
                  <Paperclip className="h-3.5 w-3.5 shrink-0" aria-hidden />
                  <span className="truncate">{a.file_name}</span>
                </span>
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
