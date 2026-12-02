"use client";

import { useState } from "react";
import { AlertCircle, ArrowRight, CheckCircle2, FileText, Send } from "lucide-react";
import { isCraft, missingRequired } from "@/lib/assessment/required";
import { SECTIONS } from "./SectionNav";
import type { FormAnswers, PartnerDocument } from "./types";

interface ReviewStepProps {
  answers: FormAnswers;
  documents: PartnerDocument[];
  /** Opens a section; with a question number, scrolls to that question. */
  onGoTo: (step: number, ref?: string) => void;
  /** Submits; resolves to an error message, or null when it worked. */
  onSubmit: () => Promise<string | null>;
}

/** "5.9_gst_certificate" → "5.9" */
function questionNumber(ref: string | null | undefined): string {
  return ref?.split("_")[0] ?? "";
}

/** The last page: what's still required, each section at a glance, and Submit. */
export function ReviewStep({ answers, documents, onGoTo, onSubmit }: ReviewStepProps) {
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const missing = missingRequired(answers, documents);
  const sections = SECTIONS.filter((s) => s.step !== 6 || isCraft(answers));
  const ready = missing.length === 0;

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

      {/* Status: one line. The questions themselves are listed under their sections. */}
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

      {/* Each section, with its unanswered required questions. */}
      <ul className="divide-y divide-[#E7DFD3] overflow-hidden rounded-xl border border-[#E7DFD3] bg-white">
        {sections.map((s) => {
          const left = missing.filter((m) => m.step === s.step);
          const files = documents.filter((d) => questionNumber(d.question_ref).startsWith(`${String(s.step)}.`)).length;
          return (
            <li key={s.step} className="space-y-2 p-4">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[16px] font-medium text-[#1E1A16]">
                    {String(s.step)}. {s.title}
                  </p>
                  <p className={`text-[14px] ${left.length === 0 ? "text-[#2D7D46]" : "text-[#9A4A2E]"}`}>
                    {left.length === 0 ? "Done" : `${String(left.length)} required left`}
                    {files > 0 && <span className="text-[#6B6259]"> · {files === 1 ? "1 file" : `${String(files)} files`}</span>}
                  </p>
                </div>
                <button type="button" onClick={() => onGoTo(s.step)} className="inv-btn-secondary shrink-0 !py-2 !text-[14px]">
                  Open
                </button>
              </div>
              {left.length > 0 && (
                <ul className="space-y-0.5">
                  {left.map((m) => (
                    <li key={`${m.ref}-${m.label}`}>
                      <button
                        type="button"
                        onClick={() => onGoTo(m.step, m.ref)}
                        className="flex w-full items-center justify-between gap-3 rounded-lg px-2 py-1.5 text-left text-[15px] text-[#1E1A16] hover:bg-[#FAF7F2]"
                      >
                        <span>
                          <span className="font-semibold">{m.ref}</span> {m.label}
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

      {/* Uploaded files, by question. */}
      <div className="space-y-2">
        <h3 className="text-[16px] font-semibold normal-case tracking-normal text-[#1E1A16]">Your files ({documents.length})</h3>
        {documents.length === 0 ? (
          <p className="text-[15px] text-[#6B6259]">No files uploaded yet.</p>
        ) : (
          <ul className="space-y-1.5">
            {[...documents]
              .sort((a, b) => questionNumber(a.question_ref).localeCompare(questionNumber(b.question_ref), undefined, { numeric: true }))
              .map((d) => (
                <li key={d.id} className="flex items-center gap-2 text-[15px] text-[#1E1A16]">
                  <FileText className="h-4 w-4 shrink-0 text-[#9A4A2E]" aria-hidden="true" />
                  <span className="shrink-0 font-semibold">{questionNumber(d.question_ref)}</span>
                  <span className="truncate">{d.file_name}</span>
                </li>
              ))}
          </ul>
        )}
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
