"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Loader2, Send, X } from "lucide-react";
import type { ReviewSupplier } from "@/lib/list-uploads/types";
import { errorFrom } from "./read-stream";
import { sendingSummary, type EmailStatus, type Progress } from "./sending-summary";

interface Props {
  suppliers: ReviewSupplier[];
  /** status: the invitation's status as saved ("pending" until the server has sent the email). */
  onInvited: (supplierId: string, invitationId: string, status: string) => void;
  onClose: () => void;
}

interface Preview {
  subject: string;
  html: string;
  /** "existing": the supplier is already on Varna and gets the existing-supplier email. */
  kind: "new" | "existing";
}

interface Queued {
  invitationId: string;
  name: string;
}

/** Requests made at once while queuing. */
const QUEUE_PARALLEL = 4;
const POLL_MS = 3_000;
const FINAL: ReadonlySet<EmailStatus> = new Set(["sent", "failed", "needs_check"]);

/**
 * Preview each approved supplier's email, then queue them all. The server
 * sends them within the email limits; this window only shows progress and
 * can be closed once everything is queued (a few seconds).
 */
export default function InviteDialog({ suppliers, onInvited, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [queue] = useState(suppliers);
  const [index, setIndex] = useState(0);
  const [previews, setPreviews] = useState<Record<string, Preview | { error: string }>>({});
  const [phase, setPhase] = useState<"preview" | "queuing" | "tracking">("preview");
  const [handled, setHandled] = useState(0);
  const [queued, setQueued] = useState<Queued[]>([]);
  const [notQueued, setNotQueued] = useState<{ name: string; error: string }[]>([]);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [pollFailed, setPollFailed] = useState(false);
  const current = queue[index];
  const busy = phase === "queuing";

  // While queuing: warn before the tab is closed or reloaded.
  useEffect(() => {
    if (!busy) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [busy]);

  // Open as a modal once mounted. No close() on cleanup: its "close" event
  // would tell the parent to remove this dialog again.
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);

  useEffect(() => {
    if (!current || previews[current.id]) return;
    const stop = new AbortController();
    void (async () => {
      const response = await fetch(`/api/superadmin/list-uploads/${current.upload_id}/invite`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ supplierId: current.id, action: "preview" }),
      });
      const result = response.ok
        ? (({ subject, preview_html, email_kind }) => ({ subject, html: preview_html, kind: email_kind }))(
            (await response.json()) as { subject: string; preview_html: string; email_kind: Preview["kind"] },
          )
        : { error: await errorFrom(response) };
      if (!stop.signal.aborted) setPreviews((p) => ({ ...p, [current.id]: result }));
    })();
    return () => {
      stop.abort();
    };
  }, [current, previews]);

  // Follow the queued emails until each one is sent, failed or needs a check.
  const allFinal =
    progress !== null &&
    queued.every((q) => {
      const email = progress.emails.find((e) => e.invitation_id === q.invitationId);
      return email !== undefined && FINAL.has(email.status);
    });
  useEffect(() => {
    if (phase !== "tracking" || queued.length === 0 || allFinal) return;
    let cancelled = false;
    const poll = async () => {
      try {
        const response = await fetch("/api/superadmin/list-uploads/outbox", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ invitationIds: queued.map((q) => q.invitationId) }),
        });
        if (!response.ok) throw new Error(await errorFrom(response));
        const body = (await response.json()) as Progress;
        if (!cancelled) {
          setProgress(body);
          setPollFailed(false);
        }
      } catch {
        if (!cancelled) setPollFailed(true);
      }
    };
    void poll();
    const timer = setInterval(() => void poll(), POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [phase, queued, allFinal]);

  /** Queue every email, a few requests at a time. Sending happens on the server. */
  async function queueAll() {
    setPhase("queuing");
    const done: Queued[] = [];
    const failed: { name: string; error: string }[] = [];
    let next = 0;
    let count = 0;
    const worker = async () => {
      for (let supplier = queue[next++]; supplier; supplier = queue[next++]) {
        const name = supplier.company_name ?? "Supplier";
        try {
          const response = await fetch(`/api/superadmin/list-uploads/${supplier.upload_id}/invite`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ supplierId: supplier.id, action: "send" }),
          });
          const body = (await response.json().catch(() => ({}))) as { invitation_id?: string; error?: string };
          if (body.invitation_id) onInvited(supplier.id, body.invitation_id, "pending");
          if (response.ok && body.invitation_id) done.push({ invitationId: body.invitation_id, name });
          else failed.push({ name, error: body.error ?? "Could not queue the email." });
        } catch {
          failed.push({ name, error: "No connection to the server. It stays approved, so you can send it later." });
        }
        setHandled(++count);
      }
    };
    await Promise.all(Array.from({ length: Math.min(QUEUE_PARALLEL, queue.length) }, worker));
    setQueued(done);
    setNotQueued(failed);
    setPhase("tracking");
  }

  const preview = current ? previews[current.id] : undefined;
  const summary = phase === "tracking" ? sendingSummary(queued, progress) : null;
  const nameOf = new Map(queued.map((q) => [q.invitationId, q.name]));
  const problems = [
    ...notQueued.map((f) => `${f.name}: ${f.error}`),
    ...(summary?.failed ?? []).map((e) => `${nameOf.get(e.invitation_id) ?? "Supplier"}: ${e.last_error ?? "Sending failed."}`),
  ];
  const toCheck = (summary?.needsCheck ?? []).map((e) => nameOf.get(e.invitation_id) ?? "Supplier");
  const finishedCount = summary ? summary.sent + summary.failed.length + summary.needsCheck.length : 0;
  const estimate = Math.ceil(queue.length / (progress?.perMinute ?? 30));
  // Which email each gets is decided again when it's sent; this is the count as of now.
  const existing = queue.filter((s) => s.on_varna).length;

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      onCancel={(e) => {
        if (busy) e.preventDefault();
      }}
      aria-labelledby="invite-title"
      className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-3xl overflow-hidden rounded-[var(--sa-radius-lg)] border border-[var(--sa-border)] bg-[var(--sa-white)] p-0 text-[var(--sa-ink)] shadow-[var(--sa-shadow-lg)] backdrop:bg-[rgba(30,26,22,0.4)] backdrop:backdrop-blur-[2px]"
    >
      <div className="flex max-h-[calc(100dvh-2rem)] flex-col">
        <header className="flex items-center gap-3 border-b border-[var(--sa-border)] px-5 py-4">
          <h2 id="invite-title" className="flex-1 text-[17px] font-semibold">
            Invite {queue.length === 1 ? "1 supplier" : `${String(queue.length)} suppliers`}
          </h2>
          <button
            type="button"
            onClick={() => dialog.current?.close()}
            disabled={busy}
            aria-label="Close"
            className="cursor-pointer disabled:cursor-not-allowed! rounded p-1 text-[var(--sa-muted)] hover:bg-[var(--sa-sand)] disabled:opacity-40"
          >
            <X className="h-5 w-5" aria-hidden />
          </button>
        </header>

        {phase === "preview" ? (
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="flex flex-wrap items-center gap-2 border-b border-[var(--sa-border)] bg-[var(--sa-canvas)] px-5 py-2.5 text-[13px]">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{current?.company_name}</p>
                <p className="truncate text-xs text-[var(--sa-muted)]">To: {current?.email}</p>
              </div>
              {preview && !("error" in preview) && (
                <span className={`sa-pill shrink-0 ${preview.kind === "existing" ? "sa-pill-sent" : "sa-pill-draft"}`}>
                  {preview.kind === "existing" ? "Existing-supplier email" : "Invitation email"}
                </span>
              )}
              <div className="flex items-center gap-1">
                <button type="button" className="cursor-pointer disabled:cursor-not-allowed! rounded p-1.5 hover:bg-[var(--sa-sand)] disabled:opacity-40" disabled={index === 0} onClick={() => setIndex(index - 1)} aria-label="Previous email">
                  <ChevronLeft className="h-4 w-4" aria-hidden />
                </button>
                <span className="text-xs tabular-nums text-[var(--sa-muted)]">{index + 1} of {queue.length}</span>
                <button type="button" className="cursor-pointer disabled:cursor-not-allowed! rounded p-1.5 hover:bg-[var(--sa-sand)] disabled:opacity-40" disabled={index >= queue.length - 1} onClick={() => setIndex(index + 1)} aria-label="Next email">
                  <ChevronRight className="h-4 w-4" aria-hidden />
                </button>
              </div>
            </div>
            <div className="min-h-[320px] flex-1 overflow-hidden">
              {!preview ? (
                <p className="flex h-full min-h-[320px] items-center justify-center gap-2 text-[13px] text-[var(--sa-muted)]">
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Loading preview…
                </p>
              ) : "error" in preview ? (
                <p role="alert" className="p-5 text-[13px] text-[var(--sa-danger-fg)]">{preview.error}</p>
              ) : (
                <div className="flex h-full flex-col">
                  <p className="border-b border-[var(--sa-border)] px-5 py-2 text-[13px]"><span className="text-[var(--sa-muted)]">Subject:</span> {preview.subject}</p>
                  <iframe title={`Email to ${current?.company_name ?? "supplier"}`} srcDoc={preview.html} sandbox="" className="h-[55dvh] w-full border-0 bg-white" />
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-3 overflow-y-auto px-5 py-6" aria-live="polite">
            <p className="flex items-center gap-2 text-[13px]">
              {(busy || (summary && !summary.done)) && <Loader2 className="h-4 w-4 animate-spin text-[var(--sa-accent)]" aria-hidden />}
              {busy
                ? `Queuing ${String(handled)} of ${String(queue.length)}… keep this open for a few seconds.`
                : summary?.message}
            </p>
            {!busy && summary && !summary.done && (
              <p className="text-xs text-[var(--sa-muted)]">You can close this window: the server keeps sending.</p>
            )}
            {pollFailed && (
              <p className="text-xs text-[var(--sa-muted)]">Can&apos;t reach the server to show progress right now. Sending isn&apos;t affected.</p>
            )}
            <div
              role="progressbar"
              aria-label={busy ? "Queuing" : "Sending"}
              aria-valuemin={0}
              aria-valuemax={busy ? queue.length : Math.max(1, queued.length)}
              aria-valuenow={busy ? handled : finishedCount}
              className="h-2 overflow-hidden rounded-full bg-[var(--sa-sand)]"
            >
              <div
                className="h-full rounded-full bg-[var(--sa-accent)] transition-[width]"
                style={{ width: `${String(busy ? (handled / queue.length) * 100 : (finishedCount / Math.max(1, queued.length)) * 100)}%` }}
              />
            </div>
            {problems.length > 0 && (
              <div>
                <p className="text-[13px] font-medium text-[var(--sa-danger-fg)]">Not sent</p>
                <ul className="list-disc pl-5 text-[13px] text-[var(--sa-danger-fg)]">
                  {problems.map((p, i) => <li key={i}>{p}</li>)}
                </ul>
              </div>
            )}
            {toCheck.length > 0 && (
              <div>
                <p className="text-[13px] font-medium">Check before sending again</p>
                <p className="text-xs text-[var(--sa-muted)]">Sending was cut off, so these may or may not have arrived. They won&apos;t be sent again automatically.</p>
                <ul className="list-disc pl-5 text-[13px]">
                  {toCheck.map((name, i) => <li key={i}>{name}</li>)}
                </ul>
              </div>
            )}
          </div>
        )}

        <footer className="flex flex-wrap items-center gap-3 border-t border-[var(--sa-border)] px-5 py-3">
          {phase === "preview" ? (
            <>
              <p className="flex-1 text-xs text-[var(--sa-muted)]">
                {existing > 0 &&
                  `${existing === queue.length ? (existing === 1 ? "This supplier is" : "All are") : `${String(existing)} of ${String(queue.length)} ${existing === 1 ? "is" : "are"}`} already on Varna and get the existing-supplier email. `}
                Each email is sent with the supplier&apos;s own details. The server sends them, about {estimate} min for all; you don&apos;t need to keep this open.
              </p>
              <button type="button" className="cursor-pointer sa-btn-primary" onClick={() => void queueAll()}>
                <Send className="h-4 w-4" aria-hidden /> Send {queue.length === 1 ? "invitation" : `${String(queue.length)} invitations`}
              </button>
            </>
          ) : (
            <button type="button" className="cursor-pointer disabled:cursor-not-allowed! sa-btn-primary ml-auto disabled:opacity-50" disabled={busy} onClick={() => dialog.current?.close()}>
              Close
            </button>
          )}
        </footer>
      </div>
    </dialog>
  );
}
