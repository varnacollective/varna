"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import { PartnerInvitation, FormAnswers, PartnerDocument } from "./types";
import { WelcomeStep } from "./WelcomeStep";
import { Section1Enterprise } from "./Section1Enterprise";
import { Section2Products } from "./Section2Products";
import { Section3Environment } from "./Section3Environment";
import { Section4People } from "./Section4People";
import { Section5Legal } from "./Section5Legal";
import { Section6Craft } from "./Section6Craft";
import { Section7Sustainability } from "./Section7Sustainability";
import { ReviewStep } from "./ReviewStep";
import { ThankYouStep } from "./ThankYouStep";
import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import SectionNav from "./SectionNav";
import HelpChat from "./HelpChat";
import { missingRequired } from "@/lib/assessment/required";

interface OnboardingFormProps {
  invitation: PartnerInvitation;
  initialData?: FormAnswers;
  initialDocs?: PartnerDocument[];
  /** Longest help-chat question allowed. */
  helpMaxChars: number;
}

export function OnboardingForm({
  invitation,
  initialData = {},
  initialDocs = [],
  helpMaxChars,
}: OnboardingFormProps) {
  // Step 0 = Welcome, 1-7 = Sections, 8 = Review, 9 = Thank you
  const [currentStep, setCurrentStep] = useState<number>(0);

  // Initialize form answers with prefill defaults from invitation
  const [answers, setAnswers] = useState<FormAnswers>(() => ({
    q1_1_legal_name: invitation.enterprise_name || "",
    q1_2_brand_name: invitation.brand_name || "",
    q1_6_email: invitation.contact_email || "",
    q1_7_phone: invitation.phone || "",
    q1_5_state: invitation.state || "",
    ...initialData,
  }));

  const [documents, setDocuments] = useState<PartnerDocument[]>(initialDocs);
  const [saveStatus, setSaveStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const saveTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const isFirstRender = useRef(true);

  // Determine if craft section applies
  const descList = answers.q1_10_description || [];
  const isCraft = descList.some(
    (d) =>
      d.includes("Craft-based production") ||
      d.includes("We combine more than one of the above")
  );

  // Autosave function
  const triggerSave = useCallback(
    async (dataToSave: FormAnswers) => {
      setSaveStatus("saving");
      try {
        const res = await fetch(`/api/invitation/${invitation.slug}/save`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ answers: dataToSave }),
        });
        if (res.ok) {
          setSaveStatus("saved");
          setTimeout(() => {
            setSaveStatus((prev) => (prev === "saved" ? "idle" : prev));
          }, 3000);
        } else {
          setSaveStatus("error");
        }
      } catch (err) {
        console.error("Autosave error:", err);
        setSaveStatus("error");
      }
    },
    [invitation.slug]
  );

  // Debounced autosave on answers change
  const handleAnswersChange = (updates: Partial<FormAnswers>) => {
    setAnswers((prev) => {
      const next = { ...prev, ...updates };

      if (saveTimeoutRef.current) {
        clearTimeout(saveTimeoutRef.current);
      }
      saveTimeoutRef.current = setTimeout(() => {
        triggerSave(next);
      }, 1200);

      return next;
    });
  };

  // Decline handler
  const handleDecline = async (reason: string) => {
    try {
      const res = await fetch(`/api/invitation/${invitation.slug}/decline`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason }),
      });
      if (res.ok) {
        window.location.reload();
      }
    } catch (err) {
      console.error("Decline error:", err);
    }
  };

  // Submit: resolves to an error message for the Review page, or null when it worked.
  const handleSubmit = async (): Promise<string | null> => {
    if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
    try {
      const res = await fetch(`/api/invitation/${invitation.slug}/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answers }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: unknown };
        return typeof data.error === "string" ? data.error : "Submitting failed. Please try again.";
      }
      setCurrentStep(9);
      window.scrollTo({ top: 0, behavior: "smooth" });
      return null;
    } catch {
      return "No connection. Please check your internet and try again.";
    }
  };

  // Navigation helpers
  const goToNextStep = () => {
    let next = currentStep + 1;
    // If not craft, skip from step 5 directly to step 7
    if (!isCraft && currentStep === 5) {
      next = 7;
    }
    setCurrentStep(next);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const goToPrevStep = () => {
    let prev = currentStep - 1;
    // If not craft, skip from step 7 back to step 5
    if (!isCraft && currentStep === 7) {
      prev = 5;
    }
    setCurrentStep(prev);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // The section on screen, so the help chat can explain its questions.
  const sectionRef = useRef<HTMLDivElement>(null);
  const sectionText = () => (currentStep >= 1 && currentStep <= 7 ? (sectionRef.current?.innerText ?? "").slice(0, 4000) : "");

  const goToStep = (step: number) => {
    setCurrentStep(step);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // Opens a section and scrolls to a question, found by its number ("3.2b ...").
  const goToQuestion = (step: number, ref?: string) => {
    goToStep(step);
    if (!ref) return;
    window.setTimeout(() => {
      const target = Array.from(document.querySelectorAll("label, h3, h4, p, span")).find((el) =>
        (el.textContent ?? "").trimStart().startsWith(`${ref} `),
      );
      target?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 150);
  };

  return (
    <div className="space-y-6">
      {/* Section bar: jump to any section; saving status on the right. */}
      {currentStep >= 1 && currentStep <= 8 && (
        <div className="sticky top-14 z-20 -mx-4 border-b border-[#E7DFD3] bg-[#FAF7F2]/95 px-4 py-3 backdrop-blur-sm sm:mx-0 sm:px-0">
          <div className="flex items-center justify-between gap-3">
            <SectionNav current={currentStep} showCraft={isCraft} onJump={goToStep} />
            <div className="flex shrink-0 items-center" aria-live="polite">
              {saveStatus === "saving" && <span className="text-[12px] text-[#6B6259]">Saving…</span>}
              {saveStatus === "saved" && (
                <span className="inv-saved-badge">
                  <Check className="w-3 h-3" aria-hidden="true" /> Saved
                </span>
              )}
              {saveStatus === "error" && (
                <button
                  type="button"
                  onClick={() => void triggerSave(answers)}
                  className="text-[12px] text-[#C0392B] underline underline-offset-2"
                >
                  Couldn&apos;t save. Try again
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {invitation.copy_choice === "copy" && currentStep <= 8 && (
        <p role="note" className="rounded-xl border border-[#E7DFD3] bg-[#FAF7F2] px-4 py-3 text-[15px] leading-relaxed text-[#4A433D]">
          Your answers and documents are copied from your last assessment. Check each section and change anything
          that&apos;s out of date before you submit.
        </p>
      )}

      {currentStep >= 1 && currentStep <= 7 && (
        <p className="text-[14px] text-[#6B6259]">
          Questions marked <span className="font-bold text-[#C0392B]" aria-hidden="true">*</span>
          <span className="sr-only">with a star</span> are required.
        </p>
      )}

      {/* Step Router */}
      {currentStep === 0 && (
        <WelcomeStep
          invitation={invitation}
          onStart={() => {
            setCurrentStep(1);
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
          onDecline={handleDecline}
        />
      )}

      <div ref={sectionRef}>
      {currentStep === 1 && (
        <Section1Enterprise
          answers={answers}
          onChange={handleAnswersChange}
        />
      )}

      {currentStep === 2 && (
        <Section2Products
          answers={answers}
          onChange={handleAnswersChange}
        />
      )}

      {currentStep === 3 && (
        <Section3Environment
          slug={invitation.slug}
          answers={answers}
          onChange={handleAnswersChange}
          documents={documents}
          onDocumentsChange={setDocuments}
        />
      )}

      {currentStep === 4 && (
        <Section4People
          slug={invitation.slug}
          answers={answers}
          onChange={handleAnswersChange}
          documents={documents}
          onDocumentsChange={setDocuments}
        />
      )}

      {currentStep === 5 && (
        <Section5Legal
          slug={invitation.slug}
          answers={answers}
          onChange={handleAnswersChange}
          documents={documents}
          onDocumentsChange={setDocuments}
        />
      )}

      {currentStep === 6 && (
        <Section6Craft
          slug={invitation.slug}
          answers={answers}
          onChange={handleAnswersChange}
          documents={documents}
          onDocumentsChange={setDocuments}
        />
      )}

      {currentStep === 7 && (
        <Section7Sustainability
          slug={invitation.slug}
          answers={answers}
          onChange={handleAnswersChange}
          documents={documents}
          onDocumentsChange={setDocuments}
        />
      )}

      </div>

      {currentStep === 8 && (
        <ReviewStep answers={answers} documents={documents} onGoTo={goToQuestion} onSubmit={handleSubmit} />
      )}

      {currentStep === 9 && (
        <ThankYouStep invitation={invitation} />
      )}

      {/* Navigation Controls (Steps 1 to 7) */}
      {currentStep >= 1 && currentStep <= 7 && (
        <div className="pt-6 border-t border-[#E7DFD3] flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={goToPrevStep}
            className="inv-btn-secondary text-xs sm:text-sm py-2.5 px-4"
          >
            <ArrowLeft className="w-4 h-4 mr-1" />
            <span>Back</span>
          </button>

          <button
            type="button"
            onClick={goToNextStep}
            className="inv-btn-primary text-xs sm:text-sm py-2.5 px-6 shadow-sm group"
          >
            <span>{currentStep === 7 ? "Continue to Review" : "Next Section"}</span>
            <ArrowRight className="w-4 h-4 ml-1 transition-transform group-hover:translate-x-1" />
          </button>
        </div>
      )}

      {/* Gentle autosave footer note */}
      {currentStep >= 1 && currentStep <= 8 && (
        <p className="text-center text-[11px] text-[#9A8E84] pt-2">
          Your answers are saved automatically. You can return anytime using your invitation link.
        </p>
      )}

      {/* Help chat; while the form is open it can list what's left and jump to it. */}
      {currentStep === 9 ? (
        <HelpChat slug={invitation.slug} maxChars={helpMaxChars} />
      ) : (
        <HelpChat
          slug={invitation.slug}
          maxChars={helpMaxChars}
          missing={missingRequired(answers, documents)}
          onGoTo={goToQuestion}
          section={sectionText}
        />
      )}
    </div>
  );
}
