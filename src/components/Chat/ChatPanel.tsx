"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, History, SquarePen, X } from "lucide-react";
import AssistantMark from "./AssistantMark";
import Composer from "./Composer";
import Launcher from "./Launcher";
import Messages from "./Messages";
import PastChats from "./PastChats";
import { useAssistant } from "./use-assistant";
import Working from "./Working";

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

  // Fetch the chat list when the panel opens, so History is ready before it's clicked.
  const { loadSessions } = assistant;
  useEffect(() => {
    if (open) void loadSessions();
  }, [open, loadSessions]);

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [assistant.messages, assistant.working, open]);

  const onListRead = useCallback((listId: string) => void listRead(listId), [listRead]);

  return (
    <>
      <Launcher ref={opener} open={open} busy={assistant.busy} onOpen={() => setOpen(true)} />

      {/* Kept mounted while closed, so a list being read keeps being followed. Only transform and opacity animate. */}
      <aside
        aria-label="Assistant"
        aria-hidden={!open}
        inert={!open}
        onKeyDown={(e) => {
          if (e.key === "Escape") close();
        }}
        className={`fixed inset-0 z-[60] flex flex-col bg-[var(--sa-white)] text-[var(--sa-ink)] transition-[transform,opacity,visibility] will-change-transform motion-reduce:transition-none sm:inset-y-3 sm:left-auto sm:right-3 sm:w-[420px] sm:rounded-[var(--sa-radius-lg)] sm:border sm:border-[var(--sa-border)] sm:shadow-[var(--sa-shadow-lg)] ${
          open
            ? "visible translate-y-0 opacity-100 duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] sm:translate-x-0"
            : "invisible translate-y-6 opacity-0 duration-200 ease-[cubic-bezier(0.4,0,1,1)] sm:translate-x-8 sm:translate-y-0"
        }`}
      >
        <header className="flex items-center gap-1 border-b border-[var(--sa-border)] px-3 py-2.5">
          <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-white" style={{ background: "var(--sa-accent)" }}>
            <AssistantMark animated={open} busy={assistant.busy} className="h-6 w-6" />
          </span>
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
                setShowPast(false);
                void assistant.open(id);
              }}
              onDelete={assistant.remove}
              onPrefetch={assistant.prefetch}
            />
          </div>
        ) : (
          <>
            <div role="log" aria-live="polite" aria-relevant="additions" className="flex flex-1 flex-col gap-3 overflow-y-auto p-4">
              {assistant.loadingChat && <ChatSkeleton />}
              {assistant.messages.length === 0 && !assistant.busy && !assistant.loadingChat && (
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
              {assistant.busy && <Working label={assistant.working ?? "Thinking"} />}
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

/** Placeholder bubbles while a chat loads the first time. */
function ChatSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading the chat" className="flex flex-col gap-3">
      {["ml-auto w-2/5", "w-4/5", "w-3/5", "ml-auto w-1/2", "w-3/4"].map((size, i) => (
        <div key={i} className={`h-9 animate-pulse rounded-[var(--sa-radius-md)] bg-[var(--sa-sand)] motion-reduce:animate-none ${size}`} />
      ))}
    </div>
  );
}
