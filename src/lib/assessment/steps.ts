/**
 * The form's screens, in order: welcome, documents, the sections, review,
 * thank you. Section n is on step n + 1.
 */
import { SECTIONS, type Answers } from "./questions";

export const WELCOME_STEP = 0;
export const DOCUMENTS_STEP = 1;
export const REVIEW_STEP = SECTIONS.length + 2;
export const THANK_YOU_STEP = REVIEW_STEP + 1;

export function stepOfSection(section: number): number {
  return section + 1;
}

export function sectionOfStep(step: number): number | null {
  const section = step - 1;
  return SECTIONS.some((s) => s.number === section) ? section : null;
}

/** Steps between Documents and Review that this supplier sees (the craft section only for craft businesses). */
export function visibleSteps(answers: Answers): number[] {
  return [
    DOCUMENTS_STEP,
    ...SECTIONS.filter((s) => !s.showIf || s.showIf(answers)).map((s) => stepOfSection(s.number)),
    REVIEW_STEP,
  ];
}

/** The next (or previous) step this supplier sees. */
export function nextStep(current: number, answers: Answers, direction: 1 | -1): number {
  const steps = [WELCOME_STEP, ...visibleSteps(answers)];
  const index = steps.indexOf(current);
  if (index < 0) return direction === 1 ? REVIEW_STEP : DOCUMENTS_STEP;
  return steps[Math.min(steps.length - 1, Math.max(0, index + direction))] ?? current;
}
