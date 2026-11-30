"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, History, Loader2, Sparkles, SquarePen, X } from "lucide-react";
import Composer from "./Composer";
import Messages from "./Messages";
import PastChats from "./PastChats";
import { useAssistant } from "./use-assistant";

const EXAMPLES = [
  "Which hotels have suppliers waiting for review?",
  "Show the suppliers missing an email for a hotel",
  "Approve all ready suppliers in the latest list",
];

/**
 * The assistant's side panel, on every superadmin page. It stays open and
 * keeps working while you move between pages; chats are saved.
 */
export default function ChatPanel() {
  const assistant = useAssistant();
  const [open, setOpen] = useState(false);
  const [showPast, setShowPast] = useState(false);
  const [draft, setDraft] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const { listRead } = assistant;

  const close = useCallback(() => {
    setOpen(false);
    // Back to the button that opened it, for keyboard users.
    requestAnimationFrame(() => opener.current?.focus());
  }, []);

  useEffect(() => {
    if (open && !showPast) input.current?.focus();
  }, [open, showPast]);

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [assistant.messages, assistant.working, open]);

  const onListRead = useCallback((listId: string) => void listRead(listId), [listRead]);

  return (
    <>
      {!open && (
        <button
          ref={opener}
          type="button"
          onClick={() => setOpen(true)}
          className="fixed bottom-4 right-4 z-[55] inline-flex cursor-pointer items-center gap-2 rounded-full bg-[var(--sa-accent)] px-4 py-2.5 text-[13px] font-medium text-white shadow-[var(--sa-shadow-lg)] hover:bg-[var(--sa-accent-hover)]"
        >
          <Sparkles className="h-4 w-4" aria-hidden />
          Assistant
          {assistant.busy && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-label="working" />}
        </button>
      )}

      <aside
        aria-label="Assistant"
        hidden={!open}
        onKeyDown={(e) => {
          if (e.key === "Escape") close();
        }}
        className="fixed inset-0 z-[60] flex flex-col bg-[var(--sa-white)] text-[var(--sa-ink)] sm:inset-y-0 sm:left-auto sm:right-0 sm:w-[420px] sm:border-l sm:border-[var(--sa-border)] sm:shadow-[var(--sa-shadow-lg)]"
      >
        <header className="flex items-center gap-1 border-b border-[var(--sa-border)] px-3 py-2.5">
          <Sparkles className="h-4 w-4 shrink-0 text-[var(--sa-accent)]" aria-hidden />
          <h2 className="min-w-0 flex-1 truncate px-1 text-[14px] font-semibold">{showPast ? "Past chats" : assistant.title}</h2>
          <button
            type="button"
            onClick={() => setShowPast((v) => !v)}
            aria-pressed={showPast}
            aria-label="Past chats"
            title="Past chats"
            className="cursor-pointer rounded p-1.5 text-[var(--sa-muted)] hover:bg-[var(--sa-sand)] hover:text-[var(--sa-ink)] aria-pressed:bg-[var(--sa-sand)] aria-pressed:text-[var(--sa-ink)]"
          >
            <History className="h-4 w-4" aria-hidden />
          </button>
          <button
            type="button"
            onClick={() => {
              assistant.newChat();
              setShowPast(false);
            }}
            disabled={assistant.busy}
            aria-label="New chat"
            title="New chat"
            className="cursor-pointer rounded p-1.5 text-[var(--sa-muted)] hover:bg-[var(--sa-sand)] hover:text-[var(--sa-ink)] disabled:cursor-not-allowed! disabled:opacity-50"
          >
            <SquarePen className="h-4 w-4" aria-hidden />
          </button>
          <button
            type="button"
            onClick={close}
            aria-label="Close the assistant"
            className="cursor-pointer rounded p-1.5 text-[var(--sa-muted)] hover:bg-[var(--sa-sand)] hover:text-[var(--sa-ink)]"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        </header>

        {showPast ? (
          <div className="flex-1 overflow-y-auto">
            <PastChats
              sessions={assistant.sessions}
              currentId={assistant.sessionId}
              load={assistant.loadSessions}
              onOpen={(id) => {
                if (assistant.busy) return;
                void assistant.open(id).then(() => setShowPast(false));
              }}
              onDelete={assistant.remove}
            />
          </div>
        ) : (
          <>
            <div role="log" aria-live="polite" aria-relevant="additions" className="flex flex-1 flex-col gap-3 overflow-y-auto p-4">
              {assistant.messages.length === 0 && !assistant.busy && (
                <div className="my-auto flex flex-col gap-3 text-[13px] text-[var(--sa-muted)]">
                  <p>
                    I can upload and read supplier lists, sort them into hotels, fix and approve suppliers, make the missing-emails
                    Excel, and send invitations. Attach a list or ask:
                  </p>
                  <ul className="flex flex-col gap-1.5">
                    {EXAMPLES.map((e) => (
                      <li key={e}>
                        <button
                          type="button"
                          onClick={() => {
                            setDraft(e);
                            input.current?.focus();
                          }}
                          className="w-full cursor-pointer rounded-[var(--sa-radius-sm)] border border-[var(--sa-border)] px-3 py-2 text-left text-[var(--sa-ink)] hover:bg-[var(--sa-sand)]"
                        >
                          {e}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <Messages messages={assistant.messages} actions={assistant.actions} onAct={assistant.act} onListRead={onListRead} />
              {assistant.working && (
                <p className="flex items-center gap-2 text-[12px] text-[var(--sa-muted)]">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> {assistant.working}…
                </p>
              )}
              {assistant.error && (
                <p role="alert" className="flex items-start gap-2 rounded-[var(--sa-radius-sm)] border border-[var(--sa-danger)] bg-[var(--sa-danger-tint)] px-3 py-2 text-[13px] text-[var(--sa-danger-fg)]">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                  <span className="flex-1">{assistant.error}</span>
                  <button type="button" onClick={assistant.clearError} aria-label="Dismiss" className="cursor-pointer">
                    <X className="h-3.5 w-3.5" aria-hidden />
                  </button>
                </p>
              )}
              <div ref={bottom} />
            </div>
            <Composer busy={assistant.busy} draft={draft} setDraft={setDraft} onSend={(text, files) => void assistant.send(text, files)} inputRef={input} />
          </>
        )}
      </aside>
    </>
  );
}
