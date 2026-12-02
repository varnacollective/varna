"use client";

import type { ReactNode } from "react";
import { Check } from "lucide-react";

/** The form's sections, numbered as in their headings. Step 8 is Review. */
export const SECTIONS: readonly { step: number; title: string }[] = [
  { step: 1, title: "About your enterprise" },
  { step: 2, title: "Your products" },
  { step: 3, title: "Your environment" },
  { step: 4, title: "Your people and community" },
  { step: 5, title: "Legal and compliance" },
  { step: 6, title: "Craft and cultural heritage" },
  { step: 7, title: "How you manage your sustainability" },
];

export const REVIEW_STEP = 8;

interface Props {
  current: number;
  /** Section 6 only applies to craft enterprises. */
  showCraft: boolean;
  onJump: (step: number) => void;
}

/** Numbered sections the supplier can jump between, plus Review at the end. */
export default function SectionNav({ current, showCraft, onJump }: Props) {
  const sections = SECTIONS.filter((s) => showCraft || s.step !== 6);
  const currentTitle = current === REVIEW_STEP ? "Review and submit" : SECTIONS.find((s) => s.step === current)?.title;

  return (
    <nav aria-label="Assessment sections" className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
      <ol className="flex items-center gap-1.5">
        {sections.map((s) => (
          <li key={s.step}>
            <StepButton
              label={String(s.step)}
              title={`Section ${String(s.step)}: ${s.title}`}
              active={s.step === current}
              onClick={() => onJump(s.step)}
            />
          </li>
        ))}
        <li aria-hidden="true" className="mx-0.5 h-px w-3 bg-[#D9CFC2]" />
        <li>
          <StepButton
            label={<Check className="h-4 w-4" aria-hidden="true" />}
            title="Review and submit"
            active={current === REVIEW_STEP}
            onClick={() => onJump(REVIEW_STEP)}
          />
        </li>
      </ol>
      <p className="text-[15px] font-medium text-[#1E1A16]">
        {current === REVIEW_STEP ? currentTitle : `Section ${String(current)}: ${currentTitle ?? ""}`}
      </p>
    </nav>
  );
}

function StepButton({
  label,
  title,
  active,
  onClick,
}: {
  label: ReactNode;
  title: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-label={title}
      aria-current={active ? "step" : undefined}
      className={
        "flex h-9 w-9 items-center justify-center rounded-full border text-[14px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#9A4A2E] " +
        (active
          ? "border-[#9A4A2E] bg-[#9A4A2E] text-white"
          : "border-[#D9CFC2] bg-white text-[#4A433D] hover:border-[#9A4A2E] hover:text-[#9A4A2E]")
      }
    >
      {label}
    </button>
  );
}
