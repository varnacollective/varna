"use client";

import { useState } from "react";
import { AlertCircle, ArrowRight, CheckCircle2, FileText, Send } from "lucide-react";
import { missingRequired } from "@/lib/assessment/required";
import { SECTIONS, type Answers } from "@/lib/assessment/questions";
import { slotOf } from "@/lib/assessment/documents";
import { FileLink } from "@/components/Questionnaire/FileLink";
import { DOCUMENTS_STEP, REVIEW_STEP, sectionOfStep, visibleSteps } from "@/lib/assessment/steps";
import type { PartnerDocument } from "./types";

interface ReviewStepProps {
  slug: string;
  answers: Answers;
  documents: PartnerDocument[];
  onChange: (updates: Record<string, unknown>) => void;
  /** Opens a step; with a question number, scrolls to that question. */
  onGoTo: (step: number, ref?: string) => void;
  /** Submits; resolves to an error message, or null when it worked. */
  onSubmit: () => Promise<string | null>;
}

function stepName(step: number): string {
  if (step === DOCUMENTS_STEP) return "Your documents";
  const number = sectionOfStep(step);
  const section = SECTIONS.find((s) => s.number === number);
  return section ? `${String(section.number)}. ${section.title}` : "";
}

/** The last page: what's still required, each step at a glance, final notes, and Submit. */
export function ReviewStep({ slug, answers, documents, onChange, onGoTo, onSubmit }: ReviewStepProps) {
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const missing = missingRequired(answers, documents);
  const steps = visibleSteps(answers).filter((s) => s !== REVIEW_STEP);
  const ready = missing.length === 0;
  const notes = typeof answers.q7_final_notes === "string" ? answers.q7_final_notes : "";

  async function submit() {
    setSubmitting(true);
    setError(null);
    const problem = await onSubmit();
    setSubmitting(false);
    if (problem) {
      setError(problem);
      setConfirming(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h2 className="text-[28px] font-serif font-normal normal-case text-[#1E1A16]">Review and submit</h2>
        <p className="text-[16px] text-[#6B6259]">Check your answers, then submit your assessment.</p>
      </div>

      {/* Status: one line. The questions themselves are listed under their steps. */}
      {ready ? (
        <div className="flex items-center gap-3 rounded-xl border border-[#BFE3C9] bg-[#EAF7ED] p-4 text-[16px] text-[#1E5631]">
          <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
          All required questions are answered.
        </div>
      ) : (
        <p className="flex items-center gap-2 rounded-xl border border-[#F0D9C8] bg-[#FDF6F0] p-4 text-[16px] font-semibold text-[#1E1A16]">
          <AlertCircle className="h-5 w-5 shrink-0 text-[#9A4A2E]" aria-hidden="true" />
          {missing.length === 1 ? "1 required question left" : `${String(missing.length)} required questions left`}
        </p>
      )}

      {/* Each step, with its unanswered required questions. */}
      <ul className="divide-y divide-[#E7DFD3] overflow-hidden rounded-xl border border-[#E7DFD3] bg-white">
        {steps.map((step) => {
          const left = missing.filter((m) => m.step === step);
          const files = step === DOCUMENTS_STEP ? documents.length : 0;
          return (
            <li key={step} className="space-y-2 p-4">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[16px] font-medium text-[#1E1A16]">{stepName(step)}</p>
                  <p className={`text-[14px] ${left.length === 0 ? "text-[#2D7D46]" : "text-[#9A4A2E]"}`}>
                    {left.length === 0 ? "Done" : `${String(left.length)} required left`}
                    {files > 0 && <span className="text-[#6B6259]"> · {files === 1 ? "1 file" : `${String(files)} files`}</span>}
                  </p>
                </div>
                <button type="button" onClick={() => onGoTo(step)} className="inv-btn-secondary shrink-0 !py-2 !text-[14px]">
                  Open
                </button>
              </div>
              {left.length > 0 && (
                <ul className="space-y-0.5">
                  {left.map((m) => (
                    <li key={`${m.ref}-${m.label}`}>
                      <button
                        type="button"
                        onClick={() => onGoTo(m.step, m.ref === "Documents" ? undefined : m.ref)}
                        className="flex w-full items-center justify-between gap-3 rounded-lg px-2 py-1.5 text-left text-[15px] text-[#1E1A16] hover:bg-[#FAF7F2]"
                      >
                        <span>
                          {m.ref !== "Documents" && <span className="font-semibold">{m.ref} </span>}
                          {m.label}
                        </span>
                        <ArrowRight className="h-4 w-4 shrink-0 text-[#9A4A2E]" aria-label="Answer" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>

      {/* Uploaded files, by document. */}
      <div className="space-y-2">
        <h3 className="text-[16px] font-semibold normal-case tracking-normal text-[#1E1A16]">Your files ({documents.length})</h3>
        {documents.length === 0 ? (
          <p className="text-[15px] text-[#6B6259]">No files uploaded yet.</p>
        ) : (
          <ul className="space-y-1.5">
            {documents.map((d) => (
              <li key={d.id} className="flex items-center gap-2 text-[15px] text-[#1E1A16]">
                <FileText className="h-4 w-4 shrink-0 text-[#9A4A2E]" aria-hidden="true" />
                <FileLink slug={slug} doc={d} />
                <span className="shrink-0 text-[13px] text-[#6B6259]">{slotOf(d.question_ref)?.title ?? ""}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Anything else, for the Varna team. */}
      <div className="space-y-2">
        <label htmlFor="final-notes" className="text-[16px] font-semibold text-[#1E1A16]">
          Anything else you&apos;d like us to know? <span className="font-normal text-[#6B6259]">(optional)</span>
        </label>
        <textarea id="final-notes" rows={3} className="inv-textarea" value={notes} onChange={(e) => onChange({ q7_final_notes: e.target.value })} />
      </div>

      {/* Submit */}
      <div className="space-y-3 rounded-xl border border-[#E7DFD3] bg-white p-4 sm:p-5">
        {error && (
          <p role="alert" className="rounded-lg bg-[#FDECEA] px-3 py-2 text-[15px] text-[#B42318]">
            {error}
          </p>
        )}
        {!confirming ? (
          <>
            <p className="text-[15px] text-[#4A433D]">
              {ready
                ? "Please check your answers. You can't change them after you submit."
                : "You can submit once all required questions are answered."}
            </p>
            <button
              type="button"
              onClick={() => setConfirming(true)}
              disabled={!ready}
              className="inv-btn-primary w-full !py-3.5 !text-[16px] font-medium disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto sm:!px-8"
            >
              <Send className="h-4 w-4" aria-hidden="true" /> Submit assessment
            </button>
          </>
        ) : (
          <>
            <p className="text-[16px] font-medium text-[#1E1A16]">Submit now? You can&apos;t change your answers afterwards.</p>
            <div className="flex flex-col-reverse gap-3 sm:flex-row">
              <button
                type="button"
                onClick={() => setConfirming(false)}
                disabled={submitting}
                className="inv-btn-secondary w-full !py-3 !text-[15px] sm:w-auto"
              >
                Go back
              </button>
              <button
                type="button"
                onClick={() => void submit()}
                disabled={submitting}
                className="inv-btn-primary w-full !py-3 !text-[15px] font-medium disabled:opacity-60 sm:w-auto sm:!px-8"
              >
                {submitting ? "Submitting…" : "Yes, submit"}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
