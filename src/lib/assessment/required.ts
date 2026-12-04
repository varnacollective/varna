/**
 * Which answers and files a supplier must give before submitting. The one
 * place this is decided: the form, the Review page, the submit API and the
 * reminders all use it. It is read from the question list (`required`), so
 * to change what is required, change `questions.ts` or `documents.ts`.
 */
import { allSlots, inSlot } from "./documents";
import { productsComplete } from "./products";
import { SECTIONS, isCraft, isShown, type Answers, type Question } from "./questions";
import { DOCUMENTS_STEP, stepOfSection } from "./steps";

export { isCraft, type Answers };

export interface UploadedDoc {
  question_ref?: string | null;
}

export interface Requirement {
  /** Question number as shown in the form, e.g. "3.2"; "Documents" for a required file. */
  ref: string;
  label: string;
  /** The form step the question is on. */
  step: number;
  /** Whether it applies to this supplier (some questions only show after another answer). */
  applies?: (answers: Answers) => boolean;
  /** Whether it has been answered. */
  done: (answers: Answers, docs: readonly UploadedDoc[]) => boolean;
}

export function isFilled(value: unknown): boolean {
  if (value === undefined || value === null) return false;
  if (typeof value === "string") return value.trim().length > 0;
  if (typeof value === "number") return Number.isFinite(value);
  if (Array.isArray(value)) return value.length > 0;
  return true;
}

function answered(question: Question, answers: Answers): boolean {
  const value = answers[question.key];
  switch (question.kind) {
    case "products":
      return productsComplete(value);
    case "suppliers":
      return (
        Array.isArray(value) &&
        value.some((row: unknown) => typeof row === "object" && row !== null && isFilled((row as { name?: unknown }).name))
      );
    case "multi":
      if (!Array.isArray(value) || value.length === 0) return false;
      // "Other" needs its text.
      if (question.otherKey && value.includes("Other") && !isFilled(answers[question.otherKey])) return false;
      return true;
    default:
      return isFilled(value);
  }
}

const QUESTION_REQUIREMENTS: Requirement[] = SECTIONS.flatMap((section) =>
  section.questions
    .filter((q) => q.required)
    .map((question) => ({
      ref: question.ref,
      label: question.label,
      step: stepOfSection(section.number),
      applies: (answers: Answers) => isShown(section, question, answers),
      done: (answers: Answers) => answered(question, answers),
    })),
);

const DOCUMENT_REQUIREMENTS: Requirement[] = allSlots()
  .filter((slot) => slot.requiredIf)
  .map((slot) => ({
    ref: "Documents",
    label: slot.title,
    step: DOCUMENTS_STEP,
    applies: (answers: Answers) => slot.requiredIf?.(answers) ?? false,
    done: (_answers: Answers, docs: readonly UploadedDoc[]) => docs.some((d) => inSlot(slot, d.question_ref)),
  }));

/** Documents first (they're the first step), then the questions in form order. */
export const REQUIREMENTS: readonly Requirement[] = [...DOCUMENT_REQUIREMENTS, ...QUESTION_REQUIREMENTS];

/** The required questions still unanswered, in form order. */
export function missingRequired(answers: Answers, docs: readonly UploadedDoc[]): Requirement[] {
  return REQUIREMENTS.filter((r) => (!r.applies || r.applies(answers)) && !r.done(answers, docs));
}

/** Required questions that apply to this supplier, per step: [answered, total]. */
export function progressByStep(answers: Answers, docs: readonly UploadedDoc[]): Map<number, { done: number; total: number }> {
  const result = new Map<number, { done: number; total: number }>();
  for (const r of REQUIREMENTS) {
    if (r.applies && !r.applies(answers)) continue;
    const entry = result.get(r.step) ?? { done: 0, total: 0 };
    entry.total += 1;
    if (r.done(answers, docs)) entry.done += 1;
    result.set(r.step, entry);
  }
  return result;
}
