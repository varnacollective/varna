"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import { SECTIONS, INDIAN_STATES, type Answers } from "@/lib/assessment/questions";
import { missingRequired } from "@/lib/assessment/required";
import { forgetDocument, fromInvitation } from "@/lib/assessment/autofill";
import {
  DOCUMENTS_STEP,
  REVIEW_STEP,
  THANK_YOU_STEP,
  WELCOME_STEP,
  nextStep,
  sectionOfStep,
  stepOfSection,
} from "@/lib/assessment/steps";
import type { PartnerDocument, PartnerInvitation } from "@/components/invitation/types";
import { WelcomeStep } from "@/components/invitation/WelcomeStep";
import { ThankYouStep } from "@/components/invitation/ThankYouStep";
import { ReviewStep } from "@/components/invitation/ReviewStep";
import SectionNav from "@/components/invitation/SectionNav";
import HelpChat from "@/components/invitation/HelpChat";
import { DocumentsStep } from "./DocumentsStep";
import { SectionStep } from "./SectionStep";
import { AutofillPanel, SourceNote } from "./Autofill";

interface Props {
  invitation: PartnerInvitation;
  /** The saved draft, if there is one. */
  initialData?: Record<string, unknown>;
  initialDocs?: PartnerDocument[];
  /** Longest help-chat question allowed. */
  helpMaxChars: number;
  /** Whether documents are read to fill in answers (switched on in the help settings). */
  documentReading: boolean;
}

type SaveStatus = "idle" | "saving" | "saved" | "error";

/** A new draft starts with what the invitation already knows, marked so documents may replace it. */
function startingAnswers(invitation: PartnerInvitation, saved: Record<string, unknown>): Record<string, unknown> {
  if (Object.keys(saved).length > 0) return saved;
  const state = invitation.state ?? "";
  return fromInvitation({
    q1_1_legal_name: invitation.enterprise_name,
    q1_2_brand_name: invitation.brand_name ?? "",
    q1_6_email: invitation.contact_email,
    q1_7_phone: invitation.phone ?? "",
    q1_5_state: (INDIAN_STATES as readonly string[]).includes(state) ? state : "",
  });
}

/** The supplier's assessment: documents first, then the sections, review and submit. Answers save as they type. */
export function AssessmentForm({ invitation, initialData = {}, initialDocs = [], helpMaxChars, documentReading }: Props) {
  const slug = invitation.slug;
  const [step, setStep] = useState(WELCOME_STEP);
  const [answers, setAnswers] = useState<Record<string, unknown>>(() => startingAnswers(invitation, initialData));
  const [documents, setDocuments] = useState<PartnerDocument[]>(initialDocs);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("idle");
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const savedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sectionRef = useRef<HTMLDivElement>(null);

  const save = useCallback(
    async (data: Answers) => {
      setSaveStatus("saving");
      try {
        const res = await fetch(`/api/invitation/${encodeURIComponent(slug)}/save`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ answers: data }),
        });
        setSaveStatus(res.ok ? "saved" : "error");
        if (res.ok) {
          if (savedTimer.current) clearTimeout(savedTimer.current);
          savedTimer.current = setTimeout(() => setSaveStatus((s) => (s === "saved" ? "idle" : s)), 3000);
        }
      } catch {
        setSaveStatus("error");
      }
    },
    [slug],
  );

  useEffect(
    () => () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
      if (savedTimer.current) clearTimeout(savedTimer.current);
    },
    [],
  );

  const change = useCallback(
    (updates: Record<string, unknown>) => {
      setAnswers((prev) => {
        const next = { ...prev, ...updates };
        if (saveTimer.current) clearTimeout(saveTimer.current);
        saveTimer.current = setTimeout(() => void save(next), 1200);
        return next;
      });
    },
    [save],
  );

  // A removed file takes the answers it filled (and the supplier didn't change) with it.
  const forget = (doc: PartnerDocument): string | null => {
    const { updates, cleared } = forgetDocument(answers, doc.id);
    change(updates);
    if (cleared.length === 0) return null;
    return `Removed ${doc.file_name} and the ${cleared.length === 1 ? "answer" : `${String(cleared.length)} answers`} it filled in.`;
  };

  const removalWarning = (doc: PartnerDocument): string | null => {
    const n = forgetDocument(answers, doc.id).cleared.length;
    if (n === 0) return null;
    return `The ${n === 1 ? "answer" : `${String(n)} answers`} it filled in will be cleared too. Answers you changed stay as they are.`;
  };

  const go = (target: number) => {
    setStep(target);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // Opens a step and scrolls to a question, found by its number ("3.2 …").
  const goToQuestion = (target: number, ref?: string) => {
    go(target);
    if (!ref) return;
    window.setTimeout(() => {
      const el = document.getElementById(`q-${ref}`) ?? Array.from(document.querySelectorAll("label, p, h3, legend")).find((e) => e.textContent.trimStart().startsWith(`${ref} `));
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
      if (el instanceof HTMLElement && el.matches("input, textarea, select")) el.focus({ preventScroll: true });
    }, 150);
  };

  async function decline(reason: string) {
    try {
      const res = await fetch(`/api/invitation/${encodeURIComponent(slug)}/decline`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason }),
      });
      if (res.ok) window.location.reload();
    } catch {
      // The welcome page stays; they can try again.
    }
  }

  async function submit(): Promise<string | null> {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    try {
      const res = await fetch(`/api/invitation/${encodeURIComponent(slug)}/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answers }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: unknown };
        return typeof data.error === "string" ? data.error : "Submitting failed. Please try again.";
      }
      go(THANK_YOU_STEP);
      return null;
    } catch {
      return "No connection. Please check your internet and try again.";
    }
  }

  const sectionNumber = sectionOfStep(step);
  const section = SECTIONS.find((s) => s.number === sectionNumber);
  const inForm = step >= DOCUMENTS_STEP && step <= REVIEW_STEP;
  const ctx = { slug, answers, onChange: change, documents, onDocumentsChange: setDocuments };
  const sectionText = () => (inForm && step !== REVIEW_STEP ? (sectionRef.current?.innerText ?? "").slice(0, 4000) : "");

  return (
    <div className="space-y-6">
      {inForm && (
        <div className="sticky top-14 z-20 -mx-4 border-b border-[#E7DFD3] bg-[#FAF7F2]/95 px-4 py-3 backdrop-blur-sm sm:mx-0 sm:px-0">
          <div className="flex items-center justify-between gap-3">
            <SectionNav current={step} answers={answers} onJump={go} />
            <div className="flex shrink-0 items-center" aria-live="polite">
              {saveStatus === "saving" && <span className="text-[12px] text-[#6B6259]">Saving…</span>}
              {saveStatus === "saved" && (
                <span className="inv-saved-badge">
                  <Check className="h-3 w-3" aria-hidden="true" /> Saved
                </span>
              )}
              {saveStatus === "error" && (
                <button type="button" onClick={() => void save(answers)} className="text-[12px] text-[#C0392B] underline underline-offset-2">
                  Couldn&apos;t save. Try again
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {invitation.copy_choice === "copy" && inForm && (
        <p role="note" className="rounded-xl border border-[#E7DFD3] bg-[#FAF7F2] px-4 py-3 text-[15px] leading-relaxed text-[#4A433D]">
          Your answers and documents are copied from your last assessment. Check each section and change anything that&apos;s out of date before you submit.
        </p>
      )}

      {step === WELCOME_STEP && <WelcomeStep invitation={invitation} onStart={() => go(DOCUMENTS_STEP)} onDecline={decline} />}

      <div ref={sectionRef}>
        {step === DOCUMENTS_STEP && (
          <DocumentsStep reading={documentReading} slug={slug} answers={answers} onChange={change} documents={documents} onDocumentsChange={setDocuments} onRemoved={forget} removalWarning={removalWarning}>
            <AutofillPanel reading={documentReading} slug={slug} answers={answers} documents={documents} onApply={change} onContinue={() => go(stepOfSection(1))} />
          </DocumentsStep>
        )}
        {section && (
          <>
            <p className="mb-4 text-[14px] text-[#6B6259]">
              Questions marked <span className="font-bold text-[#C0392B]" aria-hidden="true">*</span>
              <span className="sr-only">with a star</span> are required.
            </p>
            <SectionStep section={section} noteFor={(q) => <SourceNote question={q} answers={answers} onChange={change} />} {...ctx} />
          </>
        )}
      </div>

      {step === REVIEW_STEP && <ReviewStep slug={slug} answers={answers} documents={documents} onChange={change} onGoTo={goToQuestion} onSubmit={submit} />}

      {step === THANK_YOU_STEP && <ThankYouStep invitation={invitation} />}

      {section && (
        <div className="flex items-center justify-between gap-4 border-t border-[#E7DFD3] pt-6">
          <button type="button" onClick={() => go(nextStep(step, answers, -1))} className="inv-btn-secondary !px-4 !py-2.5 text-sm">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back
          </button>
          <button type="button" onClick={() => go(nextStep(step, answers, 1))} className="inv-btn-primary !px-6 !py-2.5 text-sm">
            {nextStep(step, answers, 1) === REVIEW_STEP ? "Continue to review" : "Next section"}
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {inForm && <p className="pt-2 text-center text-[12px] text-[#6B6259]">Your answers save automatically. You can come back any time with your invitation link.</p>}

      {step === THANK_YOU_STEP ? (
        <HelpChat slug={slug} maxChars={helpMaxChars} />
      ) : (
        <HelpChat slug={slug} maxChars={helpMaxChars} missing={missingRequired(answers, documents)} onGoTo={goToQuestion} section={sectionText} />
      )}
    </div>
  );
}
