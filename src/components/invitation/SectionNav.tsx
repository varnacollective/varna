"use client";

import type { ReactNode } from "react";
import { Check, Paperclip } from "lucide-react";
import { SECTIONS, type Answers } from "@/lib/assessment/questions";
import { DOCUMENTS_STEP, REVIEW_STEP, sectionOfStep, visibleSteps } from "@/lib/assessment/steps";

interface Props {
  current: number;
  answers: Answers;
  onJump: (step: number) => void;
}

function stepTitle(step: number): string {
  if (step === DOCUMENTS_STEP) return "Your documents";
  if (step === REVIEW_STEP) return "Review and submit";
  const number = sectionOfStep(step);
  const section = SECTIONS.find((s) => s.number === number);
  return section ? `Section ${String(section.number)}: ${section.title}` : "";
}

function stepLabel(step: number): ReactNode {
  if (step === DOCUMENTS_STEP) return <Paperclip className="h-4 w-4" aria-hidden="true" />;
  if (step === REVIEW_STEP) return <Check className="h-4 w-4" aria-hidden="true" />;
  return String(sectionOfStep(step) ?? "");
}

/** Documents, the numbered sections this supplier sees, and Review: jump to any. */
export default function SectionNav({ current, answers, onJump }: Props) {
  return (
    <nav aria-label="Assessment steps" className="min-w-0 overflow-x-auto">
      <ol className="flex items-center gap-1.5">
        {visibleSteps(answers).map((step) => (
          <li key={step} className="flex items-center gap-1.5">
            {step === REVIEW_STEP && <span aria-hidden="true" className="h-px w-2 bg-[#D9CFC2]" />}
            <button
              type="button"
              onClick={() => onJump(step)}
              title={stepTitle(step)}
              aria-label={stepTitle(step)}
              aria-current={step === current ? "step" : undefined}
              className={
                "flex h-9 w-9 shrink-0 items-center justify-center rounded-full border text-[14px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#9A4A2E] " +
                (step === current
                  ? "border-[#9A4A2E] bg-[#9A4A2E] text-white"
                  : "border-[#D9CFC2] bg-white text-[#4A433D] hover:border-[#9A4A2E] hover:text-[#9A4A2E]")
              }
            >
              {stepLabel(step)}
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}
