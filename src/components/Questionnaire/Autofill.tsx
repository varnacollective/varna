"use client";

import { useState } from "react";
import { AlertCircle, FileSearch, Loader2, Sparkles } from "lucide-react";
import {
  acceptSuggestion,
  applyProposals,
  dismissSuggestion,
  documentSource,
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
export function AutofillPanel({ slug, answers, documents, onApply, onContinue }: PanelProps) {
  const [state, setState] = useState<State>({ kind: "idle" });
  const readable = readableDocuments(documents);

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
      onApply(applied.updates);
      const failed = Array.isArray(data.failed) ? data.failed.filter((f): f is string => typeof f === "string") : [];
      setState({ kind: "done", filled: applied.filled.length, suggested: applied.suggested.length, failed });
    } catch {
      setState({ kind: "error", message: "No connection. Please check your internet and try again." });
    }
  }

  return (
    <div className="space-y-3 rounded-xl border border-[#E7C9B8] bg-[#FDF6F0] p-4 sm:p-5">
      {readable.length === 0 ? (
        <p className="text-[15px] text-[#4A433D]">
          Upload your GST or Udyam certificate, or any certificate above, and we&apos;ll fill in what we can.
        </p>
      ) : (
        <p className="text-[15px] text-[#4A433D]">
          We can read {readable.length === 1 ? "1 document" : `${String(readable.length)} documents`} to fill in your answers. It takes
          about a minute.
        </p>
      )}

      <div aria-live="polite" className="space-y-1">
        {state.kind === "reading" && (
          <p className="flex items-center gap-2 text-[15px] text-[#4A433D]">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Reading your documents…
          </p>
        )}
        {state.kind === "done" && (
          <>
            <p className="text-[15px] font-medium text-[#1E5631]">
              {state.filled === 0 && state.suggested === 0
                ? "We didn't find any new answers in your documents."
                : `${state.filled === 1 ? "1 answer" : `${String(state.filled)} answers`} filled in.` +
                  (state.suggested > 0 ? ` ${state.suggested === 1 ? "1 suggestion" : `${String(state.suggested)} suggestions`} where your documents differ from what you wrote.` : "")}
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
        {readable.length > 0 && (
          <button type="button" onClick={() => void read()} disabled={state.kind === "reading"} className="inv-btn-primary !py-3">
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            {state.kind === "done" ? "Read again" : "Fill in my answers"}
          </button>
        )}
        <button type="button" onClick={onContinue} disabled={state.kind === "reading"} className={readable.length > 0 && state.kind !== "done" ? "inv-btn-secondary !py-3" : "inv-btn-primary !py-3"}>
          {state.kind === "done" ? "Continue to the questions" : readable.length > 0 ? "Skip, answer myself" : "Continue to the questions"}
        </button>
      </div>
    </div>
  );
}

function shown(value: string | string[]): string {
  return Array.isArray(value) ? value.join(", ") : value;
}

/** Under a question: where its answer came from, or a document's different value. */
export function SourceNote({ question, answers, onChange }: { question: Question; answers: Answers; onChange: (updates: Record<string, unknown>) => void }) {
  const suggestion = suggestionsOf(answers).find((s) => s.key === question.key);
  if (suggestion) {
    return (
      <div className="space-y-2 rounded-lg border border-[#E7C9B8] bg-[#FDF6F0] p-3">
        <p className="flex items-start gap-2 text-[14px] text-[#1E1A16]">
          <FileSearch className="mt-0.5 h-4 w-4 shrink-0 text-[#9A4A2E]" aria-hidden="true" />
          <span>
            Your document <span className="font-medium">{suggestion.documentName}</span> says: <span className="font-semibold">{shown(suggestion.value)}</span>
          </span>
        </p>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => onChange(acceptSuggestion(answers, question.key))} className="inv-btn-primary !px-3 !py-1.5 !text-[14px]">
            Use this
          </button>
          <button type="button" onClick={() => onChange(dismissSuggestion(answers, question.key))} className="inv-btn-secondary !px-3 !py-1.5 !text-[14px]">
            Keep mine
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
        Filled in from <span className="font-medium">{source.documentName}</span>. Please check it.
      </span>
    </p>
  );
}
