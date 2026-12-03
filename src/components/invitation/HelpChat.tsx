"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { ArrowRight, ArrowUp, MessageCircle, X } from "lucide-react";
import type { Requirement } from "@/lib/assessment/required";

type ReplyKind = "answer" | "explain" | "chat" | "confirmed" | "missing" | "off_topic" | "offer" | "declined" | "handoff";

interface Message {
  id: string;
  question: string;
  answer: string;
  waiting: boolean;
  kind: ReplyKind;
  createdAt: string;
  /** When the Varna team replied; the reply then shows at that point in the chat. */
  repliedAt: string | null;
}

interface Props {
  slug: string;
  /** Longest question allowed (from the help settings). */
  maxChars: number;
  /** While the form is open: the required questions still unanswered. */
  missing?: readonly Requirement[];
  /** While the form is open: go to a section, or to one question in it. */
  onGoTo?: (step: number, ref?: string) => void;
  /** While the form is open: the text of the section on screen, so its questions can be explained. */
  section?: () => string;
}

const KINDS: readonly string[] = ["answer", "explain", "chat", "confirmed", "missing", "off_topic", "offer", "declined", "handoff"];
const LEFT_TO_FILL = "What's left to fill?";
/** Questions offered on an empty chat. Repeats are answered from saved answers. */
const SUGGESTIONS = ["Which files can I upload?", "Will my answers be saved?"];
/** Longer lists point to the Review page instead. */
const SHOWN_MISSING = 6;
const REVIEW_STEP = 8;

function isMessage(value: unknown): value is Message {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.id === "string" &&
    typeof v.question === "string" &&
    typeof v.answer === "string" &&
    typeof v.waiting === "boolean" &&
    typeof v.kind === "string" &&
    KINDS.includes(v.kind) &&
    (v.repliedAt === null || typeof v.repliedAt === "string")
  );
}

/** Small phones get the whole screen; the page behind shouldn't scroll. */
function useLockScroll(locked: boolean) {
  useEffect(() => {
    if (!locked || !window.matchMedia("(max-width: 639px)").matches) return;
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = before;
    };
  }, [locked]);
}

/** Touch screens: the keyboard covers half the screen, so it opens only when tapped. */
function isTouch(): boolean {
  return window.matchMedia("(pointer: coarse)").matches;
}

/** iPhones and iPads (iPads report themselves as Macs with touch). */
function isApple(): boolean {
  return /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1);
}

/**
 * The phone keyboard. On Android the page itself shrinks when it opens (see
 * the supplier layout's viewport), so the chat fits with CSS alone. iPhones
 * don't shrink the page, so there the chat is pinned to the visible area
 * each time it changes. Also reports whether the keyboard is open.
 */
function useKeyboard(active: boolean): { keyboard: boolean; pin: { top: number; bottom: number } | null } {
  const [state, setState] = useState<{ keyboard: boolean; pin: { top: number; bottom: number } | null }>({
    keyboard: false,
    pin: null,
  });
  useEffect(() => {
    const vv = window.visualViewport;
    if (!active || !vv || !window.matchMedia("(max-width: 639px)").matches) return;
    const apple = isApple();
    const update = () => {
      const keyboard = window.screen.height - vv.height > 250;
      const pin = apple ? { top: vv.offsetTop, bottom: Math.max(0, window.innerHeight - vv.height - vv.offsetTop) } : null;
      setState({ keyboard, pin });
    };
    const first = window.requestAnimationFrame(update);
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    return () => {
      window.cancelAnimationFrame(first);
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
      setState({ keyboard: false, pin: null });
    };
  }, [active]);
  return active ? state : { keyboard: false, pin: null };
}

function UserBubble({ children }: { children: ReactNode }) {
  return (
    <div className="flex justify-end">
      <p className="max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-br-md bg-[var(--inv-accent)] px-3.5 py-2.5 text-[15px] leading-snug text-white">
        {children}
      </p>
    </div>
  );
}

function BotBubble({ children, muted = false }: { children: ReactNode; muted?: boolean }) {
  return (
    <div
      className={`max-w-[85%] space-y-2 break-words rounded-2xl rounded-bl-md border border-[var(--inv-border)] bg-white px-3.5 py-2.5 text-[15px] leading-snug ${
        muted ? "text-[var(--inv-muted)]" : "text-[var(--inv-ink)]"
      }`}
    >
      {children}
    </div>
  );
}

function Chip({ children, onClick, disabled }: { children: ReactNode; onClick: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="shrink-0 rounded-full border border-[var(--inv-border-strong)] bg-white px-3 py-1.5 text-[14px] text-[var(--inv-ink)] hover:bg-[var(--inv-sand)] disabled:opacity-50"
    >
      {children}
    </button>
  );
}

/** "Need help?" for suppliers: answers from the team's facts, or the team replies. */
export default function HelpChat({ slug, maxChars, missing, onGoTo, section }: Props) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Message[] | null>(null);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const launcherRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const inputId = useId();
  const url = `/api/invitation/${encodeURIComponent(slug)}/help`;
  const formHelp = missing !== undefined && onGoTo !== undefined;

  useLockScroll(open);
  const { keyboard, pin } = useKeyboard(open);

  // Loaded each time the chat opens, so a reply from the team shows up.
  useEffect(() => {
    if (!open) return;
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
        const loaded = data.messages.filter(isMessage);
        // Keep "what's left" lists shown here; they aren't saved.
        setMessages((prev) => [...loaded, ...(prev ?? []).filter((m) => m.id.startsWith("local-"))]);
      } catch {
        if (controller.signal.aborted) return;
        setError("No connection. Please check your internet.");
        setMessages([]);
      }
    })();
    return () => {
      controller.abort();
    };
  }, [open, url]);

  useEffect(() => {
    if (open && !isTouch()) inputRef.current?.focus();
  }, [open]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, pending]);

  // The box grows with the text, up to about four lines.
  useEffect(() => {
    const box = inputRef.current;
    if (!box) return;
    box.style.height = "auto";
    box.style.height = `${String(Math.min(box.scrollHeight, 120))}px`;
  }, [draft, open]);

  function close() {
    setOpen(false);
    window.setTimeout(() => launcherRef.current?.focus(), 0);
  }

  async function ask(text: string) {
    const question = text.trim();
    if (!question || pending) return;
    setPending(question);
    // On phones, close the keyboard so the answer has the screen.
    if (isTouch()) inputRef.current?.blur();
    setError(null);
    setDraft("");
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question, section: section?.() ?? "" }),
      });
      const data = (await res.json().catch(() => ({}))) as { message?: unknown; updated?: unknown; error?: unknown };
      if (!res.ok || !isMessage(data.message)) {
        setError(typeof data.error === "string" ? data.error : "Something went wrong. Please try again.");
        setDraft(question);
      } else {
        const message = data.message;
        const updated = isMessage(data.updated) ? data.updated : null;
        setMessages((prev) => [...(prev ?? []).map((m) => (updated && m.id === updated.id ? updated : m)), message]);
      }
    } catch {
      setError("No connection. Please check your internet and try again.");
      setDraft(question);
    }
    setPending(null);
    if (!isTouch()) inputRef.current?.focus();
  }

  /** Answered here from the form itself: no AI, nothing saved. */
  function showLeftToFill() {
    const message: Message = {
      id: `local-${String(Date.now())}`,
      question: LEFT_TO_FILL,
      answer: "",
      waiting: false,
      kind: "missing",
      createdAt: new Date().toISOString(),
      repliedAt: null,
    };
    setMessages((prev) => [...(prev ?? []), message]);
  }

  function goTo(step: number, ref?: string) {
    setOpen(false);
    onGoTo?.(step, ref);
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void ask(draft);
    }
  }

  // Each question where it was asked; a team reply where it arrived.
  const timeline = (messages ?? [])
    .flatMap((m) => {
      const items = [{ m, team: false, at: m.createdAt }];
      if (m.kind === "handoff" && m.repliedAt) items.push({ m, team: true, at: m.repliedAt });
      return items;
    })
    .sort((a, b) => a.at.localeCompare(b.at));

  const lastMissingId = messages?.findLast((m) => m.kind === "missing")?.id;
  const empty = messages !== null && messages.length === 0 && !pending;

  function missingList() {
    if (!missing) return null;
    if (missing.length === 0) {
      return (
        <BotBubble>
          <p>All required questions are answered. You can submit on the Review page.</p>
          <button type="button" onClick={() => goTo(REVIEW_STEP)} className="font-medium text-[var(--inv-accent)] underline underline-offset-2">
            Go to Review
          </button>
        </BotBubble>
      );
    }
    const shown = missing.slice(0, SHOWN_MISSING);
    const more = missing.length - shown.length;
    return (
      <BotBubble>
        <p>
          {missing.length === 1 ? "1 required question is left." : `${String(missing.length)} required questions are left.`} Tap
          one to go to it.
        </p>
        <ul className="-mx-1.5">
          {shown.map((m) => (
            <li key={`${m.ref}-${m.label}`}>
              <button
                type="button"
                onClick={() => goTo(m.step, m.ref)}
                className="flex w-full items-center justify-between gap-2 rounded-lg px-1.5 py-1.5 text-left hover:bg-[var(--inv-canvas)]"
              >
                <span>
                  <span className="font-semibold">{m.ref}</span> {m.label}
                </span>
                <ArrowRight className="h-4 w-4 shrink-0 text-[var(--inv-accent)]" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
        {more > 0 && (
          <button type="button" onClick={() => goTo(REVIEW_STEP)} className="font-medium text-[var(--inv-accent)] underline underline-offset-2">
            See all {missing.length} on the Review page
          </button>
        )}
      </BotBubble>
    );
  }

  const [settling, setSettling] = useState<string | null>(null);

  /** The supplier's yes or no to sending a question to the team. */
  async function settle(id: string, choice: "send" | "decline") {
    if (settling) return;
    setSettling(id);
    setError(null);
    try {
      const res = await fetch(url, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, choice }),
      });
      const data = (await res.json().catch(() => ({}))) as { message?: unknown; error?: unknown };
      if (!res.ok || !isMessage(data.message)) {
        setError(typeof data.error === "string" ? data.error : "Something went wrong. Please try again.");
      } else {
        const updated = data.message;
        setMessages((prev) => prev?.map((m) => (m.id === id ? updated : m)) ?? null);
      }
    } catch {
      setError("No connection. Please check your internet and try again.");
    }
    setSettling(null);
  }

  /** Jumps to a question higher up in the chat and briefly highlights it. */
  function showQuestion(id: string) {
    const el = document.getElementById(`help-q-${id}`);
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
    el?.animate([{ opacity: 0.4 }, { opacity: 1 }], { duration: 900, iterations: 2 });
  }

  /** The team's reply, at the time it came, quoting the question it answers (like a chat app). */
  function teamReply(m: Message) {
    const sent = m.repliedAt ? new Date(m.repliedAt) : null;
    return (
      <div className="max-w-[85%] space-y-1.5 rounded-2xl rounded-bl-md border border-[var(--inv-border)] bg-white px-3 pt-2 pb-1.5 text-[15px] leading-snug text-[var(--inv-ink)]">
        <p className="text-[13px] font-semibold text-[var(--inv-accent)]">Varna team</p>
        <button
          type="button"
          onClick={() => showQuestion(m.id)}
          className="flex w-full overflow-hidden rounded-lg bg-[var(--inv-sand)] text-left hover:bg-[var(--inv-sand-hover)]"
          aria-label={`Replying to your question: ${m.question}. Show it in the chat`}
        >
          <span className="w-1 shrink-0 bg-[var(--inv-accent)]" aria-hidden="true" />
          <span className="min-w-0 px-2.5 py-1.5">
            <span className="block text-[13px] font-semibold text-[var(--inv-accent)]">You</span>
            <span className="block truncate text-[13px] text-[var(--inv-muted)]">{m.question}</span>
          </span>
        </button>
        <p className="whitespace-pre-wrap px-0.5">{m.answer}</p>
        {sent && (
          <p className="text-right text-[11px] text-[var(--inv-caption)]">
            <time dateTime={sent.toISOString()}>
              {sent.toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}
            </time>
          </p>
        )}
      </div>
    );
  }

  function reply(m: Message) {
    if (m.kind === "handoff") {
      return (
        <BotBubble muted>
          {m.repliedAt ? "Sent to the Varna team." : "Sent. The Varna team will reply here and by email."}
        </BotBubble>
      );
    }
    if (m.kind === "missing") {
      if (formHelp && m.id === lastMissingId) return missingList();
      return <BotBubble muted>The Review page lists what&apos;s still required.</BotBubble>;
    }
    return (
      <div className="space-y-2">
        <BotBubble muted={m.waiting}>
          <p className="whitespace-pre-wrap">{m.answer}</p>
        </BotBubble>
        {m.kind === "offer" && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void settle(m.id, "send")}
              disabled={settling !== null}
              className="inv-btn-primary !rounded-full !px-4 !py-1.5 !text-[14px] disabled:opacity-60"
            >
              {settling === m.id ? "Sending…" : "Send to the Varna team"}
            </button>
            <Chip onClick={() => void settle(m.id, "decline")} disabled={settling !== null}>
              No thanks
            </Chip>
          </div>
        )}
        {m.kind === "declined" && <p className="px-1 text-[13px] text-[var(--inv-caption)]">Not sent</p>}
        {m.kind === "off_topic" && formHelp && (
          <div className="flex flex-wrap gap-2">
            <Chip onClick={close}>Continue the form</Chip>
          </div>
        )}
      </div>
    );
  }

  if (!open) {
    return (
      <button
        ref={launcherRef}
        type="button"
        onClick={() => setOpen(true)}
        className="inv-btn-primary fixed bottom-[max(1rem,env(safe-area-inset-bottom))] right-4 z-40 !rounded-full !px-5 !py-3 !text-[15px] shadow-lg sm:bottom-6 sm:right-6"
      >
        <MessageCircle className="h-5 w-5" aria-hidden="true" />
        Need help?
      </button>
    );
  }

  return (
    <section
      role="dialog"
      aria-labelledby={titleId}
      onKeyDown={(e) => {
        if (e.key === "Escape") close();
      }}
      style={pin ?? undefined}
      className="fixed inset-0 z-50 flex flex-col bg-[var(--inv-canvas)] sm:inset-auto sm:bottom-6 sm:right-6 sm:h-[min(640px,calc(100dvh-6rem))] sm:w-[400px] sm:overflow-hidden sm:rounded-2xl sm:border sm:border-[var(--inv-border)] sm:shadow-2xl"
    >
      <header className="flex items-center gap-3 border-b border-[var(--inv-border)] bg-white px-4 py-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--inv-accent-tint)] text-[var(--inv-accent)]">
          <MessageCircle className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id={titleId} className="text-[16px] font-semibold normal-case tracking-normal text-[var(--inv-ink)]">
            Help
          </h2>
          <p className="text-[13px] text-[var(--inv-muted)]">Questions about the assessment</p>
        </div>
        <button
          type="button"
          onClick={close}
          className="flex h-10 w-10 items-center justify-center rounded-full text-[var(--inv-muted)] hover:bg-[var(--inv-sand)]"
          aria-label="Close help"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </header>

      <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-4" aria-live="polite">
        {messages === null && (
          <div className="space-y-3" aria-label="Loading">
            <div className="h-10 w-2/3 animate-pulse rounded-2xl bg-[var(--inv-sand)]" />
            <div className="ml-auto h-10 w-1/2 animate-pulse rounded-2xl bg-[var(--inv-sand)]" />
          </div>
        )}

        {empty && (
          <div className="space-y-3">
            <BotBubble>
              <p>Hi! Ask me anything about filling in the assessment.</p>
            </BotBubble>
            <div className="flex flex-wrap gap-2">
              {formHelp && <Chip onClick={showLeftToFill}>{LEFT_TO_FILL}</Chip>}
              {SUGGESTIONS.map((s) => (
                <Chip key={s} onClick={() => void ask(s)}>
                  {s}
                </Chip>
              ))}
            </div>
          </div>
        )}

        {timeline.map((item) =>
          item.team ? (
            <div key={`reply-${item.m.id}`}>{teamReply(item.m)}</div>
          ) : (
            <div key={item.m.id} id={`help-q-${item.m.id}`} className="space-y-2">
              <UserBubble>{item.m.question}</UserBubble>
              {reply(item.m)}
            </div>
          ),
        )}

        {pending && (
          <div className="space-y-2">
            <UserBubble>{pending}</UserBubble>
            <div className="inline-flex items-center gap-1 rounded-2xl rounded-bl-md border border-[var(--inv-border)] bg-white px-4 py-3.5" aria-label="Finding the answer">
              {[0, 150, 300].map((delay) => (
                <span
                  key={delay}
                  className="h-2 w-2 animate-bounce rounded-full bg-[var(--inv-caption)]"
                  style={{ animationDelay: `${String(delay)}ms` }}
                />
              ))}
            </div>
          </div>
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void ask(draft);
        }}
        className={`space-y-2 border-t border-[var(--inv-border)] bg-white px-3 pt-3 ${keyboard ? "pb-2" : "pb-[max(0.75rem,env(safe-area-inset-bottom))]"}`}
      >
        {error && (
          <p role="alert" className="px-1 text-[14px] text-[var(--inv-danger)]">
            {error}
          </p>
        )}
        {formHelp && !empty && messages !== null && (
          <div className="flex gap-2 overflow-x-auto px-1">
            <Chip onClick={showLeftToFill} disabled={pending !== null}>
              {LEFT_TO_FILL}
            </Chip>
          </div>
        )}
        <label htmlFor={inputId} className="sr-only">
          Your question
        </label>
        <div className="flex items-end gap-2 rounded-3xl border border-[var(--inv-border-strong)] bg-white py-1.5 pl-4 pr-1.5 focus-within:border-[var(--inv-accent)]">
          <textarea
            id={inputId}
            ref={inputRef}
            rows={1}
            maxLength={maxChars}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Type your question"
            className="max-h-[120px] min-h-[36px] flex-1 resize-none border-0 bg-transparent py-1.5 text-[16px] leading-snug text-[var(--inv-ink)] outline-none placeholder:text-[var(--inv-caption)] focus:ring-0"
          />
          <button
            type="submit"
            disabled={!draft.trim() || pending !== null}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--inv-accent)] text-white hover:bg-[var(--inv-accent-hover)] disabled:bg-[var(--inv-sand)] disabled:text-[var(--inv-caption)]"
            aria-label="Send question"
          >
            <ArrowUp className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
        {!keyboard && (
          <p className="px-1 text-center text-[12px] text-[var(--inv-caption)]">The Varna team can see your questions.</p>
        )}
      </form>
    </section>
  );
}
