"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent, type SyntheticEvent } from "react";
import { HelpCircle, Send, X } from "lucide-react";

interface Message {
  id: string;
  question: string;
  answer: string;
  waiting: boolean;
  createdAt: string;
}

interface Props {
  slug: string;
  /** Longest question allowed (from the help settings). */
  maxChars: number;
}

function isMessage(value: unknown): value is Message {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return typeof v.id === "string" && typeof v.question === "string" && typeof v.answer === "string" && typeof v.waiting === "boolean";
}

/** "Need help?" for suppliers: answers from the FAQ, or the team replies. */
export default function HelpChat({ slug, maxChars }: Props) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Message[] | null>(null);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const titleId = useId();
  const inputId = useId();
  const url = `/api/invitation/${encodeURIComponent(slug)}/help`;

  useEffect(() => {
    if (!open || messages !== null) return;
    const controller = new AbortController();
    void (async () => {
      try {
        const res = await fetch(url, { signal: controller.signal });
        const data = (await res.json().catch(() => ({}))) as { messages?: unknown; error?: unknown };
        if (!res.ok || !Array.isArray(data.messages)) {
          setError(typeof data.error === "string" ? data.error : "We couldn't load your questions.");
          setMessages([]);
          return;
        }
        setMessages(data.messages.filter(isMessage));
      } catch {
        if (controller.signal.aborted) return;
        setError("No connection. Please check your internet.");
        setMessages([]);
      }
    })();
    return () => {
      controller.abort();
    };
  }, [open, messages, url]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [messages, pending]);

  async function send(event?: SyntheticEvent) {
    event?.preventDefault();
    const question = draft.trim();
    if (!question || pending) return;
    setPending(question);
    setError(null);
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question }),
      });
      const data = (await res.json().catch(() => ({}))) as { message?: unknown; error?: unknown };
      if (!res.ok || !isMessage(data.message)) {
        setError(typeof data.error === "string" ? data.error : "Something went wrong. Please try again.");
      } else {
        const message = data.message;
        setMessages((prev) => [...(prev ?? []), message]);
        setDraft("");
      }
    } catch {
      setError("No connection. Please check your internet and try again.");
    }
    setPending(null);
    inputRef.current?.focus();
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void send();
    }
    if (event.key === "Escape") setOpen(false);
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inv-btn-primary fixed bottom-4 right-4 z-40 inline-flex items-center gap-2 rounded-full px-4 py-3 text-sm font-medium shadow-lg"
      >
        <HelpCircle className="h-5 w-5" aria-hidden="true" />
        Need help?
      </button>
    );
  }

  return (
    <section
      role="dialog"
      aria-labelledby={titleId}
      className="fixed inset-x-0 bottom-0 z-40 flex max-h-[85vh] flex-col border border-[#E7DFD3] bg-white shadow-2xl sm:inset-x-auto sm:bottom-4 sm:right-4 sm:w-[380px] sm:rounded-2xl"
    >
      <header className="flex items-center justify-between border-b border-[#E7DFD3] px-4 py-3">
        <h2 id={titleId} className="text-base font-medium text-[#1E1A16]">
          Questions about the assessment
        </h2>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="rounded p-1 text-[#6B6259] hover:bg-[#FAF7F2]"
          aria-label="Close help"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </header>

      <div ref={listRef} className="flex-1 space-y-4 overflow-y-auto px-4 py-4" aria-live="polite">
        {messages === null && <p className="text-sm text-[#6B6259]">Loading…</p>}
        {messages?.length === 0 && !pending && (
          <p className="text-sm leading-relaxed text-[#6B6259]">
            Ask anything about filling in the assessment, for example which documents you need.
          </p>
        )}
        {messages?.map((m) => (
          <div key={m.id} className="space-y-2">
            <p className="ml-8 whitespace-pre-wrap rounded-2xl rounded-br-sm bg-[#F3EEE6] px-3 py-2 text-sm text-[#1E1A16]">
              {m.question}
            </p>
            <p
              className={`mr-8 whitespace-pre-wrap rounded-2xl rounded-bl-sm border px-3 py-2 text-sm ${
                m.waiting ? "border-dashed border-[#E7DFD3] text-[#6B6259]" : "border-[#E7DFD3] text-[#1E1A16]"
              }`}
            >
              {m.answer}
            </p>
          </div>
        ))}
        {pending && (
          <div className="space-y-2">
            <p className="ml-8 whitespace-pre-wrap rounded-2xl rounded-br-sm bg-[#F3EEE6] px-3 py-2 text-sm text-[#1E1A16]">
              {pending}
            </p>
            <p className="mr-8 text-sm text-[#6B6259]">Finding the answer…</p>
          </div>
        )}
      </div>

      <form onSubmit={(e) => void send(e)} className="space-y-2 border-t border-[#E7DFD3] px-4 py-3">
        {error && (
          <p role="alert" className="text-sm text-[#B42318]">
            {error}
          </p>
        )}
        <label htmlFor={inputId} className="sr-only">
          Your question
        </label>
        <div className="flex items-end gap-2">
          <textarea
            id={inputId}
            ref={inputRef}
            rows={2}
            maxLength={maxChars}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Type your question"
            className="inv-textarea min-h-[44px] flex-1 resize-none text-sm"
          />
          <button
            type="submit"
            disabled={!draft.trim() || pending !== null}
            className="inv-btn-primary inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full disabled:opacity-50"
            aria-label="Send question"
          >
            <Send className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <p className="text-xs text-[#6B6259]">Your questions are saved so the Varna team can help you.</p>
      </form>
    </section>
  );
}
