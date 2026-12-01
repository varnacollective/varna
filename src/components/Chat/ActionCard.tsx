"use client";

import { useState } from "react";
import { Check, Loader2, Send, Undo2, X } from "lucide-react";
import type { ChatActionRow } from "@/lib/chat/types";

const STATUS: Record<ChatActionRow["status"], { label: string; pill: string }> = {
  proposed: { label: "Waiting for you", pill: "sa-pill-pending" },
  done: { label: "Done", pill: "sa-pill-active" },
  undone: { label: "Undone", pill: "sa-pill-draft" },
  cancelled: { label: "Cancelled", pill: "sa-pill-draft" },
  failed: { label: "Failed", pill: "sa-pill-declined" },
};

interface Props {
  action: ChatActionRow;
  onAct: (what: "confirm" | "cancel" | "undo") => Promise<void>;
}

/** What the assistant did or prepared: Confirm/Cancel for a send, Undo for a change. */
export default function ActionCard({ action, onAct }: Props) {
  const [pending, setPending] = useState<"confirm" | "cancel" | "undo" | null>(null);
  const status = STATUS[action.status];
  const result = action.result as { queued?: number; failed?: unknown[] } | null;

  async function run(what: "confirm" | "cancel" | "undo") {
    setPending(what);
    try {
      await onAct(what);
    } finally {
      setPending(null);
    }
  }

  const button = "inline-flex cursor-pointer items-center gap-1.5 disabled:cursor-not-allowed! disabled:opacity-50";
  return (
    <div className="rounded-[var(--sa-radius-md)] border border-[var(--sa-border)] bg-[var(--sa-canvas)] p-3 text-[13px]">
      <div className="flex items-start justify-between gap-2">
        <p className="font-medium text-[var(--sa-ink)]">
          {action.tool === "send_invitations" && <Send className="mr-1.5 inline h-3.5 w-3.5 align-[-2px]" aria-hidden />}
          {action.summary}
        </p>
        <span className={`sa-pill ${status.pill} shrink-0`}>{status.label}</span>
      </div>
      {action.tool === "send_invitations" && action.status === "proposed" && (
        <p className="mt-1 text-[12px] text-[var(--sa-muted)]">Emails can’t be called back once sent.</p>
      )}
      {result?.queued !== undefined && (
        <p className="mt-1 text-[12px] text-[var(--sa-muted)]">
          {result.queued} queued{result.failed && result.failed.length > 0 ? `, ${String(result.failed.length)} not invited` : ""}.
        </p>
      )}
      {(action.status === "proposed" || action.undoable) && (
        <div className="mt-2 flex flex-wrap gap-2">
          {action.status === "proposed" ? (
            <>
              <button type="button" className={`sa-btn-primary ${button}`} disabled={pending !== null} onClick={() => void run("confirm")}>
                {pending === "confirm" ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Check className="h-3.5 w-3.5" aria-hidden />}
                Confirm and send
              </button>
              <button type="button" className={`sa-btn-secondary ${button}`} disabled={pending !== null} onClick={() => void run("cancel")}>
                <X className="h-3.5 w-3.5" aria-hidden /> Cancel
              </button>
            </>
          ) : (
            <button type="button" className={`sa-btn-secondary ${button}`} disabled={pending !== null} onClick={() => void run("undo")}>
              {pending === "undo" ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Undo2 className="h-3.5 w-3.5" aria-hidden />}
              Undo
            </button>
          )}
        </div>
      )}
    </div>
  );
}
