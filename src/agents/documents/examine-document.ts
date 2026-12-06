/**
 * Examining one supplier document for scoring: the AI task and the checks on
 * its answer. The AI reads and quotes (type, issuer, holder, numbers, dates,
 * scope, standards, accreditation, results); every value must appear in its
 * quote, every GSTIN must pass its check character and every PAN its format, or the answer goes
 * back to the AI. Grading the document is code (`src/lib/scoring/register.ts`).
 */
import { z } from "zod/v4";
import type { AiTask } from "../list/ai/task";
import type { InputFile } from "../list/ai/provider";
import { DOCUMENT_TYPE_IDS } from "@/lib/scoring/document-types";
import { validPan } from "@/lib/scoring/ids";
import { EXAMINE_DOCUMENT_PROMPT_VERSION, EXAMINE_INSTRUCTIONS } from "./examine-prompt";
import { appearsIn, validGstin } from "./read-document";

const Fact = z.strictObject({ value: z.string().min(1).max(400), quote: z.string().min(1).max(800) });
export type Fact = z.infer<typeof Fact>;
/** `{"value": null}` (as weaker models write it) means the same as null. */
const MaybeFact = z.preprocess(
  (v) => (typeof v === "object" && v !== null && "value" in v && (v.value === null || v.value === "") ? null : v),
  Fact.nullable(),
);

export const ISSUER_KINDS = ["government", "certification_body", "laboratory", "consultant_or_ngo", "the_business", "other", "unknown"] as const;
export type IssuerKind = (typeof ISSUER_KINDS)[number];
export const NUMBER_KINDS = ["gstin", "pan", "udyam", "cin", "fssai", "certificate", "other"] as const;
export type NumberKind = (typeof NUMBER_KINDS)[number];

export const ExaminedDocument = z.strictObject({
  type: z.enum(DOCUMENT_TYPE_IDS),
  title: Fact,
  issuer: MaybeFact,
  issuer_kind: z.enum(ISSUER_KINDS),
  holder: MaybeFact,
  numbers: z.array(z.strictObject({ kind: z.enum(NUMBER_KINDS), value: z.string().min(1).max(100), quote: z.string().min(1).max(800) })).max(20),
  issued_on: MaybeFact,
  valid_until: MaybeFact,
  scope: MaybeFact,
  standards: z.array(Fact).max(20),
  accreditation: MaybeFact,
  results: z.array(Fact).max(10),
});
export type ExaminedDocument = z.infer<typeof ExaminedDocument>;

export const ExamineAnswer = z.strictObject({ documents: z.array(ExaminedDocument).max(20) });
export type ExamineAnswer = z.infer<typeof ExamineAnswer>;

export function checkExamined(answer: ExamineAnswer): string[] {
  const problems: string[] = [];
  answer.documents.forEach((doc, i) => {
    const at = `documents[${String(i)}]`;
    const fact = (name: string, f: Fact | null) => {
      if (f && !appearsIn(f.value, f.quote)) problems.push(`${at}.${name}: "${f.value}" isn't in its quote. Quote the exact words that contain it.`);
    };
    fact("title", doc.title);
    fact("issuer", doc.issuer);
    fact("holder", doc.holder);
    fact("issued_on", doc.issued_on);
    fact("valid_until", doc.valid_until);
    fact("scope", doc.scope);
    fact("accreditation", doc.accreditation);
    doc.standards.forEach((s, j) => fact(`standards[${String(j)}]`, s));
    doc.results.forEach((r, j) => fact(`results[${String(j)}]`, r));
    doc.numbers.forEach((n, j) => {
      fact(`numbers[${String(j)}]`, n);
      if (n.kind === "gstin" && validGstin(n.value) === null) {
        problems.push(`${at}.numbers[${String(j)}]: "${n.value}" isn't a valid GSTIN (15 characters with a matching check character). Copy it again exactly, or use kind "other" if it is another number.`);
      }
      if (n.kind === "pan" && validPan(n.value) === null) {
        problems.push(`${at}.numbers[${String(j)}]: "${n.value}" isn't a PAN (5 letters, 4 digits, 1 letter). Copy it again exactly, or use kind "other" if it is another number.`);
      }
    });
  });
  return problems;
}

export function examineDocumentTask(file: InputFile): AiTask<ExamineAnswer> {
  return {
    type: "examine_document",
    promptVersion: EXAMINE_DOCUMENT_PROMPT_VERSION,
    instructions: EXAMINE_INSTRUCTIONS,
    input: "Examine the attached file.",
    files: [file],
    outputSchema: ExamineAnswer,
    check: checkExamined,
    maxOutputTokens: 12_000,
  };
}
