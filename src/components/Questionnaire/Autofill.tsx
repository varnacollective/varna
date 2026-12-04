"use client";

import { useState } from "react";
import { AlertCircle, FileSearch, Loader2, Sparkles } from "lucide-react";
import {
  acceptSuggestion,
  applyProposals,
  dismissSuggestion,
  documentSource,
  READ_KEY,
  readDocumentIds,
  suggestionsOf,
  type Proposal,
} from "@/lib/assessment/autofill";
import { allSlots, inSlot } from "@/lib/assessment/documents";
import { NONE_YET, type Answers, type Question } from "@/lib/assessment/questions";
import type { PartnerDocument } from "@/components/invitation/types";

function isProposalList(v: unknown): v is Proposal[] {
  return Array.isArray(v) && v.every((p) => typeof p === "object" && p !== null && typeof (p as { key?: unknown }).key === "string");
}

/** Files the AI can read to fill in answers. */
export function readableDocuments(documents: readonly PartnerDocument[]): PartnerDocument[] {
  const slots = allSlots().filter((s) => s.read);
  return documents.filter((d) => slots.some((s) => inSlot(s, d.question_ref)));
}

interface PanelProps {
  /** Whether documents are read to fill in answers; if not, only Continue. */
  reading: boolean;
  slug: string;
  answers: Answers;
  documents: PartnerDocument[];
  onApply: (updates: Record<string, unknown>) => void;
  onContinue: () => void;
}

type State =
  | { kind: "idle" }
  | { kind: "reading" }
  | { kind: "done"; filled: number; suggested: number; failed: string[] }
  | { kind: "error"; message: string };

/** Under the documents: read them and fill in answers, or continue without. */
const documentsLabel = (n: number) => (n === 1 ? "1 document" : `${String(n)} documents`);
const answersLabel = (n: number) => (n === 1 ? "1 answer" : `${String(n)} answers`);

export function AutofillPanel({ reading, slug, answers, documents, onApply, onContinue }: PanelProps) {
  const [state, setState] = useState<State>({ kind: "idle" });
  if (!reading) {
    return (
      <div className="space-y-3 rounded-xl border border-[#E7C9B8] bg-[#FDF6F0] p-4 sm:p-5">
        <p className="text-[15px] text-[#4A433D]">
          {documents.length > 0 ? "Thanks, your documents are saved. You can add more later too." : "Upload your documents above, or add them later."}
        </p>
        <button type="button" onClick={onContinue} className="inv-btn-primary !py-3">
          Continue to the questions
        </button>
      </div>
    );
  }
  const readable = readableDocuments(documents);
  const readIds = readDocumentIds(answers);
  const readBefore = readIds.length > 0;
  const fresh = readable.filter((d) => !readIds.includes(d.id));
  const offerRead = readable.length > 0 && (!readBefore || fresh.length > 0);

  async function read() {
    setState({ kind: "reading" });
    try {
      const res = await fetch(`/api/invitation/${encodeURIComponent(slug)}/read-documents`, { method: "POST" });
      const data = (await res.json().catch(() => ({}))) as { proposals?: unknown; failed?: unknown; error?: unknown };
      if (!res.ok || !isProposalList(data.proposals)) {
        setState({ kind: "error", message: typeof data.error === "string" ? data.error : "Reading your documents failed. Please try again, or continue and answer yourself." });
        return;
      }
      const applied = applyProposals(answers, data.proposals, NONE_YET);
      onApply({ ...applied.updates, [READ_KEY]: readable.map((d) => d.id) });
      const failed = Array.isArray(data.failed) ? data.failed.filter((f): f is string => typeof f === "string") : [];
      setState({ kind: "done", filled: applied.filled.length, suggested: applied.suggested.length, failed });
    } catch {
      setState({ kind: "error", message: "No connection. Please check your internet and try again." });
    }
  }

  return (
    <div className="space-y-3 rounded-xl border border-[#E7C9B8] bg-[#FDF6F0] p-4 sm:p-5">
      {state.kind !== "reading" &&
        (readable.length === 0 ? (
          <p className="text-[15px] text-[#4A433D]">
            Upload your GST or Udyam certificate, or any certificate above, and we&apos;ll fill in what we can.
          </p>
        ) : !readBefore ? (
          <p className="text-[15px] text-[#4A433D]">
            We can read {documentsLabel(readable.length)} to fill in your answers. It takes about a minute.
          </p>
        ) : fresh.length > 0 ? (
          <p className="text-[15px] font-medium text-[#1E1A16]">
            You&apos;ve added {fresh.length === 1 ? "1 new document" : `${String(fresh.length)} new documents`} since we last read them.
          </p>
        ) : state.kind === "idle" ? (
          <p className="text-[15px] text-[#4A433D]">We&apos;ve read your documents. The answers we filled in are marked in the sections.</p>
        ) : null)}

      <div aria-live="polite" className="space-y-1">
        {state.kind === "reading" && (
          <p className="flex items-center gap-2 text-[15px] text-[#4A433D]">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Reading your documents…
          </p>
        )}
        {state.kind === "done" && fresh.length === 0 && (
          <>
            <p className="text-[15px] font-medium text-[#1E5631]">
              {state.filled === 0 && state.suggested === 0
                ? "We didn't find any new answers in your documents."
                : [
                    state.filled > 0 ? `${answersLabel(state.filled)} filled in.` : "",
                    state.suggested > 0
                      ? `${state.suggested === 1 ? "1 answer where a file says" : `${String(state.suggested)} answers where a file says`} something different from what you wrote.`
                      : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
            </p>
            {state.filled + state.suggested > 0 && <p className="text-[14px] text-[#4A433D]">They&apos;re marked in the sections. Please check each one.</p>}
            {state.failed.length > 0 && (
              <ul className="space-y-0.5 text-[14px] text-[#9A4A2E]">
                {state.failed.map((note) => (
                  <li key={note}>{note}</li>
                ))}
              </ul>
            )}
          </>
        )}
        {state.kind === "error" && (
          <p role="alert" className="flex items-start gap-1.5 text-[14px] text-[#B42318]">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            {state.message}
          </p>
        )}
      </div>

      <div className="flex flex-col gap-2 sm:flex-row">
        {offerRead && (
          <button type="button" onClick={() => void read()} disabled={state.kind === "reading"} className="inv-btn-primary !py-3">
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            {readBefore ? `Read ${fresh.length === 1 ? "1 new document" : `${String(fresh.length)} new documents`}` : "Fill in my answers"}
          </button>
        )}
        <button type="button" onClick={onContinue} disabled={state.kind === "reading"} className={offerRead ? "inv-btn-secondary !py-3" : "inv-btn-primary !py-3"}>
          {offerRead && !readBefore ? "Skip, answer myself" : "Continue to the questions"}
        </button>
      </div>
    </div>
  );
}

function shown(value: unknown): string {
  if (Array.isArray(value)) return value.filter((v) => typeof v === "string").join(", ");
  return typeof value === "string" || typeof value === "number" ? String(value) : "";
}

/** Under a question: where its answer came from, or a document's different value. */
export function SourceNote({ question, answers, onChange }: { question: Question; answers: Answers; onChange: (updates: Record<string, unknown>) => void }) {
  const suggestion = suggestionsOf(answers).find((s) => s.key === question.key);
  if (suggestion) {
    return (
      <div className="space-y-2 rounded-lg border border-[#E7C9B8] bg-[#FDF6F0] p-3">
        <p className="flex items-start gap-2 text-[14px] font-medium text-[#1E1A16]">
          <FileSearch className="mt-0.5 h-4 w-4 shrink-0 text-[#9A4A2E]" aria-hidden="true" />
          <span className="min-w-0 break-words">This file says something different: {suggestion.documentName}</span>
        </p>
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2 gap-y-1 text-[14px]">
          <dt className="text-[#6B6259]">You wrote:</dt>
          <dd className="break-words font-semibold text-[#1E1A16]">{shown(answers[question.key]) || "—"}</dd>
          <dt className="text-[#6B6259]">The file says:</dt>
          <dd className="break-words font-semibold text-[#1E1A16]">{shown(suggestion.value)}</dd>
        </dl>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => onChange(acceptSuggestion(answers, question.key))} className="inv-btn-primary !px-3 !py-1.5 !text-[14px]">
            Use the file&apos;s answer
          </button>
          <button type="button" onClick={() => onChange(dismissSuggestion(answers, question.key))} className="inv-btn-secondary !px-3 !py-1.5 !text-[14px]">
            Keep what I wrote
          </button>
        </div>
      </div>
    );
  }
  const source = documentSource(answers, question.key);
  if (!source) return null;
  return (
    <p className="flex items-start gap-1.5 text-[13px] text-[#9A4A2E]">
      <FileSearch className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>
        Filled in from <span className="font-medium">{source.documentName}</span>. Change it if it&apos;s wrong.
      </span>
    </p>
  );
}
