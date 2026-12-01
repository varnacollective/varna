"use client";

import { useEffect, useState } from "react";
import { Loader2, MessageSquare, Trash2 } from "lucide-react";
import type { ChatSessionRow } from "@/lib/chat/types";
import { groupByDate } from "./dates";

interface Props {
  sessions: ChatSessionRow[] | null;
  currentId: string | null;
  load: () => Promise<void>;
  onOpen: (id: string) => void;
  onDelete: (id: string) => Promise<void>;
  /** Start fetching a chat the pointer or focus is on. */
  onPrefetch: (id: string) => void;
}

/** Saved chats by date; open one to carry on, or delete it. */
export default function PastChats({ sessions, currentId, load, onOpen, onDelete, onPrefetch }: Props) {
  const [confirming, setConfirming] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);

  useEffect(() => {
    void load();
  }, [load]);

  if (!sessions) {
    return (
      <p className="flex items-center gap-2 p-4 text-[13px] text-[var(--sa-muted)]">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Loading chats…
      </p>
    );
  }
  if (sessions.length === 0) return <p className="p-4 text-[13px] text-[var(--sa-muted)]">No saved chats yet.</p>;

  return (
    <nav aria-label="Past chats" className="flex flex-col gap-4 p-3">
      {groupByDate(sessions, new Date()).map((group) => (
        <section key={group.label}>
          <h3 className="sa-nav-group-label px-2 pb-1">{group.label}</h3>
          <ul className="flex flex-col">
            {group.sessions.map((s) => (
              <li key={s.id} className="group flex items-center gap-1 rounded-[var(--sa-radius-sm)] hover:bg-[var(--sa-sand)]">
                {confirming === s.id ? (
                  <div className="flex w-full flex-wrap items-center justify-between gap-2 px-2 py-1.5 text-[13px]">
                    <span>Delete this chat?</span>
                    <span className="flex gap-1.5">
                      <button
                        type="button"
                        className="cursor-pointer rounded px-2 py-1 font-medium text-[var(--sa-danger-fg)] hover:bg-[var(--sa-danger-tint)] disabled:cursor-not-allowed!"
                        disabled={deleting === s.id}
                        onClick={() => {
                          setDeleting(s.id);
                          void onDelete(s.id).finally(() => {
                            setDeleting(null);
                            setConfirming(null);
                          });
                        }}
                      >
                        {deleting === s.id ? "Deleting…" : "Delete"}
                      </button>
                      <button type="button" className="cursor-pointer rounded px-2 py-1 hover:bg-[var(--sa-white)]" onClick={() => setConfirming(null)}>
                        Keep
                      </button>
                    </span>
                  </div>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => onOpen(s.id)}
                      onPointerEnter={() => onPrefetch(s.id)}
                      onFocus={() => onPrefetch(s.id)}
                      aria-current={s.id === currentId ? "true" : undefined}
                      className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 px-2 py-1.5 text-left text-[13px] text-[var(--sa-ink)] aria-[current=true]:font-semibold"
                    >
                      <MessageSquare className="h-3.5 w-3.5 shrink-0 text-[var(--sa-muted)]" aria-hidden />
                      <span className="truncate">{s.title}</span>
                      <span className="ml-auto shrink-0 text-[11px] text-[var(--sa-caption)]">
                        {new Date(s.updated_at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirming(s.id)}
                      aria-label={`Delete "${s.title}"`}
                      className="cursor-pointer rounded p-1.5 text-[var(--sa-muted)] hover:text-[var(--sa-danger-fg)] focus-visible:opacity-100 sm:opacity-0 sm:group-hover:opacity-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden />
                    </button>
                  </>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </nav>
  );
}
