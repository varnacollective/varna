import { z } from "zod/v4";
import { judgeSources, type JudgeAnswer } from "@/agents/scoring/judge-indicators";
import type { Answers } from "@/lib/assessment/questions";
import { applyDocuments } from "./apply-documents";
import { applyJudgement } from "./apply-judgement";
import { calculateScore, INDICATORS, scoringInputsSchema, type IndicatorId, type ScoreResult, type ScoringInputs } from "./calculate";
import { EVIDENCE, TIERS, type Tier } from "./framework";
import { proposeFromAnswers, type AnswerProposals } from "./from-answers";
import { checkIds, type IdCheck } from "./ids";
import { proposeReadiness } from "./readiness";
import { registerRows, type EnterpriseFacts, type ExaminedFile, type RegisterRow } from "./register";
import { applyRegistryResults, certificateLookups, foundNumbers, registryLookups, type RegistryLookup, type RegistryResult } from "./registry";

/**
 * One supplier's score review, put together from what was stored: the
 * answers, the AI's document exams and judgements, the registry results and
 * the reviewer's edits. All code, run on every view, so a change to a rule
 * or a reviewer's click shows at once and no AI is called again.
 */

const IndicatorEdit = z.strictObject({ input: z.union([z.number(), z.string()]).nullable(), evidence: z.enum(EVIDENCE).nullable() });

/** What a reviewer changed. Anything left out keeps the proposal. */
export const ScoringEdits = z.strictObject({
  tier: z.enum(TIERS).optional(),
  craftLed: z.boolean().optional(),
  materialInnovation: z.boolean().optional(),
  womenLed: z.boolean().optional(),
  indicators: z.partialRecord(z.enum(INDICATORS), IndicatorEdit).optional(),
  rk1Deduction: z.number().min(0).max(100).optional(),
  rk3Deduction: z.number().min(0).max(100).optional(),
  /** Cards the reviewer kept as they are despite a warning (indicator ids, "tier", "craft"). */
  kept: z.array(z.string().min(1).max(20)).max(60).optional(),
});
export type ScoringEdits = z.infer<typeof ScoringEdits>;

export interface ProposedInputs {
  tier: Tier | null;
  craftLed: boolean;
  materialInnovation: boolean;
  womenLed: boolean;
  indicators: Record<IndicatorId, { input: number | string | null; evidence: ScoringInputs["E1"]["evidence"] }>;
  rk1Deduction: number;
  rk3Deduction: number;
}

export interface Assembled {
  register: RegisterRow[];
  idChecks: IdCheck[];
  /** Registration numbers to check on the government portals (recorded; Approve waits for them). */
  lookups: RegistryLookup[];
  /** Certificates and the public list to look them up on (a link for the reviewer, nothing recorded). */
  certificateLinks: RegistryLookup[];
  proposals: AnswerProposals;
  /** Everything a person should look at; hard stops first. */
  flags: string[];
  hardStops: string[];
  proposed: ProposedInputs;
  /** The proposal with the reviewer's edits: what the score uses. */
  inputs: ProposedInputs;
  /** null until the inputs are complete and valid (for example, the tier is set). */
  score: ScoreResult | null;
  inputProblems: string[];
}

const str = (answers: Answers, key: string) => (typeof answers[key] === "string" ? answers[key].trim() : "");

export function enterpriseFacts(answers: Answers): EnterpriseFacts {
  return { legalName: str(answers, "q1_1_legal_name"), brandName: str(answers, "q1_2_brand_name"), gstin: str(answers, "q1_9_gstin"), udyam: str(answers, "q1_8_udyam") };
}

const total = (proposals: AnswerProposals, block: "RK1" | "RK3") => Math.min(100, proposals.deductions.filter((d) => d.block === block).reduce((s, d) => s + d.points, 0));

/** The proposal with a reviewer's edits on top. */
export function withEdits(proposed: ProposedInputs, edits: ScoringEdits): ProposedInputs {
  return {
    tier: edits.tier ?? proposed.tier,
    craftLed: edits.craftLed ?? proposed.craftLed,
    materialInnovation: edits.materialInnovation ?? proposed.materialInnovation,
    womenLed: edits.womenLed ?? proposed.womenLed,
    indicators: { ...proposed.indicators, ...edits.indicators },
    rk1Deduction: edits.rk1Deduction ?? proposed.rk1Deduction,
    rk3Deduction: edits.rk3Deduction ?? proposed.rk3Deduction,
  };
}

/** The scorable inputs, or what is missing or invalid. */
export function scoreOf(inputs: ProposedInputs): { score: ScoreResult | null; problems: string[] } {
  const valid = toScoringInputs(inputs);
  return valid.ok ? { score: calculateScore(valid.value), problems: [] } : { score: null, problems: valid.problems };
}

export function toScoringInputs(inputs: ProposedInputs): { ok: true; value: ScoringInputs } | { ok: false; problems: string[] } {
  if (inputs.tier === null) return { ok: false, problems: ["Set the tier: there is no turnover answer."] };
  const parsed = scoringInputsSchema.safeParse({
    tier: inputs.tier,
    craftLed: inputs.craftLed,
    materialInnovation: inputs.materialInnovation,
    womenLed: inputs.womenLed,
    ...inputs.indicators,
    rk1Deduction: inputs.rk1Deduction,
    rk3Deduction: inputs.rk3Deduction,
  });
  if (parsed.success) return { ok: true, value: parsed.data };
  return { ok: false, problems: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`) };
}

export function assemble(params: {
  answers: Answers;
  exams: readonly ExaminedFile[];
  judgement: JudgeAnswer | null;
  registryResults: readonly RegistryResult[];
  edits: ScoringEdits;
  now: Date;
}): Assembled {
  const { answers, exams, judgement, registryResults, edits, now } = params;
  const facts = enterpriseFacts(answers);

  const examined = registerRows(exams, facts, now);
  const found = foundNumbers(answers, examined);
  const founded = Number(answers.q1_3_year_founded);
  const idChecks = checkIds(found, { legalName: facts.legalName, state: str(answers, "q1_5_state") || null, yearFounded: Number.isInteger(founded) ? founded : null }, now);
  const lookups = registryLookups(found, [facts.legalName, facts.brandName]);
  const certificateLinks = certificateLookups(examined, [facts.legalName, facts.brandName]);
  const registry = applyRegistryResults(examined, registryResults);

  const docs = applyDocuments(answers, proposeFromAnswers(answers, now), registry.register);
  let proposals = proposeReadiness(answers, docs);
  if (judgement) proposals = applyJudgement(answers, docs, proposals, judgement, judgeSources(answers, exams));
  else proposals = { ...proposals, flags: [...proposals.flags, "The AI judgements (E1, E3, C1–C3, product certification, illegal sources) haven't run: those are left blank."] };

  const idFlags = idChecks.filter((c) => c.result !== "passed").map((c) => `${c.result === "failed" ? "Hard stop: " : ""}ID check (${c.label}): ${c.detail}`);
  const all = [...registry.flags, ...idFlags, ...proposals.flags];
  const hardStops = all.filter((f) => f.includes("Hard stop"));

  const proposed: ProposedInputs = {
    tier: proposals.tier.tier,
    craftLed: proposals.craftLed,
    materialInnovation: proposals.materialInnovation,
    womenLed: proposals.womenLed,
    indicators: Object.fromEntries(
      INDICATORS.map((id) => {
        const p = proposals.indicators[id];
        return [id, { input: p?.input ?? null, evidence: p && p.input !== null ? p.evidence : null }];
      }),
    ) as ProposedInputs["indicators"],
    rk1Deduction: total(proposals, "RK1"),
    rk3Deduction: total(proposals, "RK3"),
  };
  const inputs = withEdits(proposed, edits);
  const valid = toScoringInputs(inputs);

  return {
    register: docs.register,
    idChecks,
    lookups,
    certificateLinks,
    proposals,
    flags: [...hardStops, ...all.filter((f) => !f.includes("Hard stop"))],
    hardStops,
    proposed,
    inputs,
    score: valid.ok ? calculateScore(valid.value) : null,
    inputProblems: valid.ok ? [] : valid.problems,
  };
}
