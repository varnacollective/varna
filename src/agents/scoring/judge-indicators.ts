/**
 * The scoring judgements code can't make from the answers alone (E1, E3,
 * C1–C3, whether the product needs a certification, any sign of illegal
 * sources): the AI task, the sources it reads, and the checks on its answer.
 * Every quote must be in the source it names, and that source must be one
 * meant for the judgement; every E1 number must be in a quote. Failures go
 * back to the AI. Capping levels the documents don't support is code
 * (`src/lib/scoring/apply-judgement.ts`).
 */
import { z } from "zod/v4";
import type { AiTask } from "../list/ai/task";
import { allQuestions, type Answers } from "@/lib/assessment/questions";
import { PRODUCT_FIELDS, productsOf, type ProductKey } from "@/lib/assessment/products";
import type { DocumentTypeId } from "@/lib/scoring/document-types";
import { CONDITIONS } from "@/lib/scoring/framework";
import { mainProduct } from "@/lib/scoring/from-answers";
import type { ExaminedFile } from "@/lib/scoring/register";
import { appearsIn } from "../documents/read-document";
import { JUDGE_INDICATORS_PROMPT_VERSION, JUDGE_INSTRUCTIONS } from "./judge-prompt";

export const JUDGEMENTS = ["E1", "E3", "C", "product_certification", "illegal_sources"] as const;
export type Judgement = (typeof JUDGEMENTS)[number];

/** One thing the AI may quote: an answer, a product field or a document. */
export interface Source {
  id: string;
  label: string;
  text: string;
  for: readonly Judgement[];
  /** For a document: the file and the kind of document. */
  document?: { fileName: string; type: DocumentTypeId };
}

// ---- sources ------------------------------------------------------------------------

const ANSWERS_FOR: Readonly<Record<string, readonly Judgement[]>> = {
  q3_2f_carbon_footprint_done: ["E1"],
  q3_2h_carbon_footprint_verifier: ["E1"],
  q3_6a_lca_done: ["E1"],
  q1_4_district: ["C"],
  q1_5_state: ["C"],
  q1_12_cooperative: ["C"],
  q1_13_cooperative_desc: ["C"],
  q1_16_founding_story: ["C"],
  q4_2_primary_income_source: ["C"],
  q4_9_community_support: ["C"],
  q6_1_craft_forms: ["C", "illegal_sources"],
  q6_2_craft_tradition_age: ["C"],
  q6_3_artisan_lineage: ["C"],
  q6_4_gi_tag_held: ["C"],
  q6_5_gi_tag_name: ["C"],
  q6_11_climate_challenges: ["C"],
  q6_12_artisan_livelihood: ["C"],
  q6_14_craft_story: ["C"],
};

const PRODUCT_FOR: Partial<Readonly<Record<ProductKey, readonly Judgement[]>>> = {
  name: ["E1", "E3", "product_certification", "illegal_sources"],
  category: ["E3", "product_certification"],
  description: ["E3", "product_certification", "illegal_sources"],
  unit: ["E1"],
  materials: ["E3", "product_certification", "illegal_sources"],
  composition: ["illegal_sources"],
  after_use: ["E3"],
  certifications: ["product_certification"],
  carbon_data: ["E1"],
  carbon_per_unit: ["E1"],
};

const DOCUMENTS_FOR: Partial<Readonly<Record<DocumentTypeId, readonly Judgement[]>>> = {
  lca_verified: ["E1"],
  carbon_consultant_report: ["E1"],
  compostability_test: ["E3"],
  recyclability_report: ["E3"],
  own_study: ["E3"],
  gi_certificate: ["C"],
  artisan_id: ["C"],
  fssai: ["product_certification"],
  product_safety_test: ["product_certification"],
  bis_certificate: ["product_certification"],
};

function answerText(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (Array.isArray(value)) return value.filter((v): v is string => typeof v === "string").join(", ");
  return "";
}

function suppliersText(value: unknown): string {
  if (!Array.isArray(value)) return "";
  return value
    .map((row: unknown, i) => {
      if (typeof row !== "object" || row === null) return "";
      const r = row as Record<string, unknown>;
      const s = (k: string) => (typeof r[k] === "string" ? r[k].trim() : "");
      if (r.isSelfSourced === true) return `${String(i + 1)}. We source it ourselves${s("supplies") ? `: ${s("supplies")}` : ""}`;
      const parts = [s("name"), s("location"), s("supplies")].filter((p) => p !== "");
      return parts.length > 0 ? `${String(i + 1)}. ${parts.join(" · ")}` : "";
    })
    .filter((line) => line !== "")
    .join("\n");
}

/** What the AI reads: the answers, the main product and the documents each judgement needs. */
export function judgeSources(answers: Answers, files: readonly ExaminedFile[]): Source[] {
  const sources: Source[] = [];
  const labels = new Map(allQuestions().map(({ question }) => [question.key, question.label]));
  for (const [key, use] of Object.entries(ANSWERS_FOR)) {
    const text = answerText(answers[key]);
    if (text) sources.push({ id: key, label: labels.get(key) ?? key, text, for: use });
  }
  const suppliers = suppliersText(answers.q5_5_top_suppliers);
  if (suppliers) sources.push({ id: "q5_5_top_suppliers", label: labels.get("q5_5_top_suppliers") ?? "Main suppliers", text: suppliers, for: ["illegal_sources"] });

  const main = mainProduct(productsOf(answers.q2_products));
  if (main) {
    for (const field of PRODUCT_FIELDS) {
      const use = PRODUCT_FOR[field.key];
      const text = main.product[field.key].trim();
      if (use && text) sources.push({ id: `product.${field.key}`, label: field.label, text, for: use });
    }
  }

  for (const file of files) {
    (file.documents ?? []).forEach((doc, i) => {
      const use = DOCUMENTS_FOR[doc.type];
      if (!use) return;
      const lines = [doc.title, doc.issuer, doc.holder, doc.issued_on, doc.valid_until, doc.scope, doc.accreditation, ...doc.standards, ...doc.results]
        .filter((f) => f !== null)
        .map((f) => f.quote);
      const id = `file:${file.fileName}${(file.documents?.length ?? 0) > 1 ? `#${String(i + 1)}` : ""}`;
      sources.push({ id, label: doc.title.value, text: [...new Set(lines)].join("\n"), for: use, document: { fileName: file.fileName, type: doc.type } });
    });
  }
  return sources;
}

export function judgeInput(sources: readonly Source[]): string {
  if (sources.length === 0) return "Sources: none.";
  return `Sources:\n${sources.map((s) => `[${s.id}] ${s.label}:\n${s.text}`).join("\n\n")}`;
}

// ---- the answer -------------------------------------------------------------------------

const Quote = z.strictObject({ source: z.string().min(1).max(300), quote: z.string().min(1).max(800) });
export type Quote = z.infer<typeof Quote>;
const quotes = z.array(Quote).max(6);
const reason = z.string().min(1).max(500);
const conditionOf = (id: "E3" | "C1" | "C2" | "C3") => z.enum(Object.keys(CONDITIONS[id]) as [string, ...string[]]);
const judged = (id: "C1" | "C2" | "C3") => z.strictObject({ condition: conditionOf(id), quotes: quotes.min(1), reason }).nullable();

export const JudgeAnswer = z.strictObject({
  E1: z
    .strictObject({
      reduction_pct: z.number().min(-1000).max(100).nullable(),
      product_co2: z.number().positive().nullable(),
      conventional_co2: z.number().positive().nullable(),
      quotes: quotes.min(1),
      reason,
    })
    .nullable(),
  E3: z.strictObject({ condition: conditionOf("E3"), claim: z.enum(["compostable", "upcyclable", "other"]), quotes: quotes.min(1), reason }).nullable(),
  C1: judged("C1"),
  C2: judged("C2"),
  C3: judged("C3"),
  product_certification: z.strictObject({ needs: z.enum(["none", "food_safety", "bis", "other"]), quotes, reason }),
  illegal_sources: z.strictObject({ concern: z.boolean(), quotes, reason }),
});
export type JudgeAnswer = z.infer<typeof JudgeAnswer>;

/** The numbers written in a text ("1,200.5" → 1200.5). */
export function numbersIn(text: string): number[] {
  return [...text.matchAll(/-?\d[\d,]*(?:\.\d+)?/g)].map((m) => Number(m[0].replace(/,/g, ""))).filter((n) => Number.isFinite(n));
}

export function checkJudged(answer: JudgeAnswer, sources: readonly Source[]): string[] {
  const problems: string[] = [];
  const byId = new Map(sources.map((s) => [s.id, s]));

  const checkQuotes = (at: string, use: Judgement, qs: readonly Quote[]) => {
    qs.forEach((q, i) => {
      const source = byId.get(q.source);
      const where = `${at}.quotes[${String(i)}]`;
      if (!source) problems.push(`${where}: there is no source "${q.source}". Use a source id from the list.`);
      else if (!source.for.includes(use)) problems.push(`${where}: source "${q.source}" isn't one to judge ${at} from.`);
      else if (!appearsIn(q.quote, source.text)) problems.push(`${where}: the quote isn't in source "${q.source}". Copy the exact words.`);
    });
  };

  const { E1, E3, C1, C2, C3, product_certification, illegal_sources } = answer;
  if (E1) {
    checkQuotes("E1", "E1", E1.quotes);
    const numbers = E1.quotes.flatMap((q) => numbersIn(q.quote));
    const quoted = (n: number) => numbers.some((m) => Math.abs(m) === Math.abs(n));
    const both = E1.product_co2 !== null && E1.conventional_co2 !== null;
    if (E1.reduction_pct === null && !both) problems.push("E1: give reduction_pct, or both product_co2 and conventional_co2; otherwise E1 is null.");
    if (E1.reduction_pct !== null && !quoted(E1.reduction_pct)) problems.push(`E1: reduction_pct ${String(E1.reduction_pct)} isn't in the quotes. Quote where the source states it.`);
    if (E1.product_co2 !== null && !quoted(E1.product_co2)) problems.push(`E1: product_co2 ${String(E1.product_co2)} isn't in the quotes.`);
    if (E1.conventional_co2 !== null && !quoted(E1.conventional_co2)) problems.push(`E1: conventional_co2 ${String(E1.conventional_co2)} isn't in the quotes.`);
  }
  if (E3) checkQuotes("E3", "E3", E3.quotes);
  if (C1) checkQuotes("C1", "C", C1.quotes);
  if (C2) checkQuotes("C2", "C", C2.quotes);
  if (C3) checkQuotes("C3", "C", C3.quotes);
  checkQuotes("product_certification", "product_certification", product_certification.quotes);
  checkQuotes("illegal_sources", "illegal_sources", illegal_sources.quotes);
  if (illegal_sources.concern && illegal_sources.quotes.length === 0) problems.push("illegal_sources: a concern needs a quote that shows it.");
  return problems;
}

export function judgeIndicatorsTask(sources: readonly Source[]): AiTask<JudgeAnswer> {
  return {
    type: "judge_indicators",
    promptVersion: JUDGE_INDICATORS_PROMPT_VERSION,
    instructions: JUDGE_INSTRUCTIONS,
    input: judgeInput(sources),
    outputSchema: JudgeAnswer,
    check: (answer) => checkJudged(answer, sources),
    maxOutputTokens: 4000,
  };
}
