"use client";

import { useEffect, useState } from "react";
import { BellOff, BellRing, Loader2 } from "lucide-react";
import type { ReminderSummary } from "@/lib/reminders/schedule";

interface Props {
  invitationId: string;
  /** From the server when the page already has it; otherwise read on mount. */
  initial?: ReminderSummary;
  /** The supplier's name, so the button says whose reminders it stops. */
  name: string;
  /** One line for a table cell; otherwise a block for a side panel. */
  compact?: boolean;
}

const day = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });

/** "Next reminder on 8 Dec (2 of 6)", and a button to stop or restart them. */
export default function ReminderControl({ invitationId, initial, name, compact = false }: Props) {
  const [summary, setSummary] = useState<ReminderSummary | null>(initial ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const url = `/api/superadmin/invitations/${invitationId}/reminders`;

  useEffect(() => {
    if (initial) return;
    let live = true;
    fetch(url)
      .then(async (r) => {
        const body = (await r.json().catch(() => ({}))) as { reminders?: ReminderSummary; error?: string };
        if (!live) return;
        if (r.ok && body.reminders) setSummary(body.reminders);
        else setError(body.error ?? "Couldn't read the reminders.");
      })
      .catch(() => live && setError("Couldn't read the reminders."));
    return () => {
      live = false;
    };
  }, [initial, url]);

  async function change(stop: boolean) {
    setBusy(true);
    setError(null);
    try {
      const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ stop }) });
      const body = (await r.json().catch(() => ({}))) as { reminders?: ReminderSummary | null; error?: string };
      if (!r.ok) throw new Error(body.error ?? "Couldn't change the reminders.");
      if (body.reminders) setSummary(body.reminders);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Couldn't change the reminders.");
    } finally {
      setBusy(false);
    }
  }

  if (!summary) {
    if (error) return <p role="alert" className="text-[12px] text-[var(--sa-danger-fg)]">{error}</p>;
    return compact ? <span className="text-[12px] text-[var(--sa-caption)]">…</span> : null;
  }
  if (summary.state === "none") return compact ? <span className="text-[12px] text-[var(--sa-caption)]">—</span> : null;

  const count = `${summary.sent} of ${summary.max} sent`;
  const line =
    summary.state === "scheduled"
      ? `${summary.nextIsLast ? "Last reminder" : "Next reminder"} on ${day(summary.nextAt)}`
      : summary.state === "stopped"
        ? "Reminders stopped"
        : summary.state === "all_sent"
          ? "All reminders sent, waiting for a reply"
          : "No response";
  const detail = summary.state === "no_response" ? `after ${summary.sent} reminder${summary.sent === 1 ? "" : "s"}` : count;

  const action =
    summary.state === "scheduled" ? (
      <button
        type="button"
        onClick={() => void change(true)}
        disabled={busy}
        aria-label={`Stop reminders to ${name}`}
        className="sa-btn-secondary inline-flex shrink-0 cursor-pointer items-center gap-1 px-2 py-1 text-[12px] disabled:cursor-not-allowed!"
      >
        {busy ? <Loader2 className="h-3 w-3 animate-spin" aria-hidden /> : <BellOff className="h-3 w-3" aria-hidden />}
        Stop
      </button>
    ) : summary.state === "stopped" ? (
      <button
        type="button"
        onClick={() => void change(false)}
        disabled={busy}
        aria-label={`Restart reminders to ${name}`}
        className="sa-btn-secondary inline-flex shrink-0 cursor-pointer items-center gap-1 px-2 py-1 text-[12px] disabled:cursor-not-allowed!"
      >
        {busy ? <Loader2 className="h-3 w-3 animate-spin" aria-hidden /> : <BellRing className="h-3 w-3" aria-hidden />}
        Restart
      </button>
    ) : null;

  const lineClass =
    summary.state === "no_response"
      ? "sa-pill sa-pill-declined"
      : summary.state === "stopped"
        ? "font-medium text-[var(--sa-muted)]"
        : "font-medium text-[var(--sa-ink)]";

  if (compact) {
    return (
      <div className="flex min-w-[150px] items-center justify-between gap-2" aria-live="polite">
        <div className="min-w-0 text-[12px] leading-tight">
          <div className={lineClass}>{line}</div>
          <div className="mt-0.5 text-[11px] text-[var(--sa-caption)]">{detail}</div>
          {error && <div role="alert" className="mt-0.5 text-[11px] text-[var(--sa-danger-fg)]">{error}</div>}
        </div>
        {action}
      </div>
    );
  }

  return (
    <section aria-labelledby={`reminders-${invitationId}`} className="mb-5 rounded-[var(--sa-radius-sm)] border border-[var(--sa-border)] px-3 py-2.5" aria-live="polite">
      <h3 id={`reminders-${invitationId}`} className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--sa-caption)]">
        Reminders
      </h3>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0 text-[13px]">
          <span className={lineClass}>{line}</span>
          <span className="text-[var(--sa-muted)]"> · {detail}</span>
          {summary.lastAt && (
            <span className="block text-[12px] text-[var(--sa-caption)]">Last one on {day(summary.lastAt)}</span>
          )}
        </div>
        {action}
      </div>
      {error && <p role="alert" className="mt-1 text-[12px] text-[var(--sa-danger-fg)]">{error}</p>}
    </section>
  );
}
