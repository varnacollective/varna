"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { AdminQuestion } from "@/lib/supplier-help/admin";
import { formatUsd, request } from "./request";

const REASONS: Record<string, string> = {
  no_faq: "FAQ is empty",
  not_in_faq: "Not in the FAQ",
  needs_person: "Needs a person",
  off_topic: "Off topic",
  ai_off: "AI switched off",
  budget: "Budget used up",
  ai_failed: "AI couldn't answer",
  supplier_limit: "Over supplier limit",
};

const SOURCES: Record<string, string> = { ai: "Answered by AI", cache: "Saved answer", team: "Answered by the team" };

interface Props {
  questions: AdminQuestion[];
  filter: "open" | "all";
  hotelNames: Record<string, string>;
  highlight: string | null;
}

function when(iso: string): string {
  return new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

function ReplyForm({ id }: { id: string }) {
  const router = useRouter();
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fieldId = `reply-${id}`;

  async function send() {
    setBusy(true);
    setError(await request("POST", `/api/superadmin/supplier-help/questions/${id}/reply`, { reply }));
    setBusy(false);
    router.refresh();
  }

  return (
    <div className="mt-3 flex flex-col gap-2">
      <label htmlFor={fieldId} className="sa-label">
        Reply (shown in their chat and emailed to them)
      </label>
      <textarea
        id={fieldId}
        className="sa-input min-h-[80px] w-full"
        value={reply}
        maxLength={4000}
        onChange={(e) => setReply(e.target.value)}
      />
      {error && (
        <p role="alert" className="text-[13px] text-[var(--sa-danger,#b42318)]">
          {error}
        </p>
      )}
      <button type="button" className="sa-btn-primary w-fit" disabled={busy || !reply.trim()} onClick={() => void send()}>
        {busy ? "Sending…" : "Send reply"}
      </button>
    </div>
  );
}

export default function QuestionsView({ questions, filter, hotelNames, highlight }: Props) {
  return (
    <div className="flex flex-col gap-4">
      <nav aria-label="Which questions" className="flex gap-2">
        <Link href="?tab=questions&show=open" className={filter === "open" ? "sa-btn-primary" : "sa-btn-secondary"}>
          Waiting for the team
        </Link>
        <Link href="?tab=questions&show=all" className={filter === "all" ? "sa-btn-primary" : "sa-btn-secondary"}>
          All questions
        </Link>
      </nav>

      {questions.length === 0 && (
        <p className="sa-card p-6 text-[13px] text-[var(--sa-muted)]">
          {filter === "open" ? "No questions are waiting. 🎉" : "No supplier has asked a question yet."}
        </p>
      )}

      <ul className="flex flex-col gap-3">
        {questions.map((q) => (
          <li
            key={q.id}
            id={`q-${q.id}`}
            className={`sa-card p-4 ${q.id === highlight ? "ring-2 ring-[var(--sa-accent)]" : ""}`}
          >
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-[var(--sa-muted)]">
              <strong className="text-[13px] text-[var(--sa-text,inherit)]">{q.enterpriseName}</strong>
              <span>{q.hotelId ? (hotelNames[q.hotelId] ?? q.hotelId) : "Varna Collective"}</span>
              <span>{when(q.createdAt)}</span>
              {q.status === "open" ? (
                <span className="sa-pill sa-pill-pending">{REASONS[q.openReason ?? ""] ?? "Waiting"}</span>
              ) : (
                <span className="sa-pill sa-pill-active">{SOURCES[q.source ?? ""] ?? "Answered"}</span>
              )}
              {q.costUsd > 0 && <span>AI cost {formatUsd(q.costUsd)}</span>}
            </div>
            <p className="mt-2 whitespace-pre-wrap break-words text-[14px]">{q.question}</p>
            {q.answer && (
              <p className="mt-2 whitespace-pre-wrap break-words border-l-2 border-[var(--sa-border)] pl-3 text-[13px] text-[var(--sa-muted)]">
                {q.answer}
                {q.source === "team" && q.replyEmailed === false && (
                  <span className="mt-1 block text-[var(--sa-danger,#b42318)]">The email didn&apos;t send; it is in their chat.</span>
                )}
              </p>
            )}
            {q.status === "open" && <ReplyForm id={q.id} />}
          </li>
        ))}
      </ul>
    </div>
  );
}
