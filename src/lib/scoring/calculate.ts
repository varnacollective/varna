import { z } from "zod";
import {
  BANDS,
  CONDITIONS,
  EVIDENCE,
  EVIDENCE_MULTIPLIER,
  FRAMEWORK_VERSION,
  INTERSECTION,
  NUMBER_BANDS,
  RK2_INDICATORS,
  TIERS,
  WEIGHTS,
  WOMEN_LED_BONUS,
  type Band,
  type Condition,
  type ConditionIndicator,
  type Evidence,
  type NumberIndicator,
  type Tier,
} from "./framework";
import { round } from "./round";

/**
 * The Sutra score calculator. Code only, no AI: it turns one supplier's
 * indicator inputs (each with its evidence type) into effective scores,
 * pillars, Impact, Readiness, Risk, the final score and band, exactly as the
 * workbook's formulas do, including how they treat a blank input.
 */

const evidence = z.enum(EVIDENCE).nullable();

const numberInput = (value: z.ZodNumber) => z.strictObject({ input: value.nullable(), evidence });

const conditionInput = <I extends ConditionIndicator>(indicator: I) =>
  z.strictObject({
    input: z.enum(Object.keys(CONDITIONS[indicator]) as [Condition<I>, ...Condition<I>[]]).nullable(),
    evidence,
  });

const percent = z.number().min(0).max(100);
const deduction = z.number().min(0).max(100).nullable();

/** One supplier's inputs. `null` = not known yet (scored as the workbook scores a blank). */
export const scoringInputsSchema = z.strictObject({
  tier: z.enum(TIERS),
  craftLed: z.boolean(),
  materialInnovation: z.boolean(),
  womenLed: z.boolean(),
  E1: numberInput(z.number()),
  E2: numberInput(percent),
  E3: conditionInput("E3"),
  E4: numberInput(z.number()),
  E5: conditionInput("E5"),
  E6: conditionInput("E6"),
  S1: numberInput(z.number().int().min(0)),
  S2: numberInput(percent),
  S3: numberInput(z.number().min(0)),
  S4: conditionInput("S4"),
  G1: numberInput(percent),
  G2: conditionInput("G2"),
  /** Ignored for Micro A. */
  G3: numberInput(percent),
  /** Ignored unless craft-led. */
  C1: conditionInput("C1"),
  C2: conditionInput("C2"),
  C3: conditionInput("C3"),
  R1: conditionInput("R1"),
  R2: conditionInput("R2"),
  R3: conditionInput("R3"),
  R4: conditionInput("R4"),
  /** Total regulatory deduction, 0–100. */
  rk1Deduction: deduction,
  /** Total material-risk deduction, 0–100. */
  rk3Deduction: deduction,
});

export type ScoringInputs = z.infer<typeof scoringInputsSchema>;

export const INDICATORS = [
  "E1", "E2", "E3", "E4", "E5", "E6",
  "S1", "S2", "S3", "S4",
  "G1", "G2", "G3",
  "C1", "C2", "C3",
  "R1", "R2", "R3", "R4",
] as const;
export type IndicatorId = (typeof INDICATORS)[number];

export interface IndicatorScore {
  raw: number;
  evidence: Evidence;
  multiplier: number;
  /** raw × multiplier, rounded to 1 decimal. */
  effective: number;
}

export interface ScoreResult {
  frameworkVersion: string;
  tier: Tier;
  /** `null` = not applicable (G3 for Micro A, C1–C3 when not craft-led). */
  indicators: Record<IndicatorId, IndicatorScore | null>;
  pillars: { E: number; S: number; G: number; C: number | null };
  impact: number;
  readiness: number;
  risk: { RK1: number; RK2: number; RK3: number; score: number };
  final: number;
  band: Band;
  intersection: boolean;
  /** RK2: % of E1–E6 and S1–S4 tagged Third-Party Verified. */
  confidence: number;
  /** Applicable indicators with no input: scored as the workbook scores a blank. */
  missingInputs: IndicatorId[];
  /** Applicable indicators with no evidence tag: counted as None/Proxy. */
  missingEvidence: IndicatorId[];
  /** S3 wage ratio below 1.0: a hard stop for a person to look at. */
  wageBelowMinimum: boolean;
}

/** The band for a final score. */
export function bandFor(final: number): Band {
  return BANDS.find((b) => final >= b.min)?.band ?? "Not Ready";
}

function isNumberIndicator(id: IndicatorId): id is NumberIndicator {
  return id in NUMBER_BANDS;
}

/** Raw score (0–100) for one indicator. A blank number counts as 0; a blank condition scores 0. */
function rawScore(id: IndicatorId, inputs: ScoringInputs): number {
  if (isNumberIndicator(id)) {
    const value = inputs[id].input ?? 0;
    const raw = NUMBER_BANDS[id](value);
    return id === "S2" && inputs.womenLed ? Math.min(100, raw + WOMEN_LED_BONUS) : raw;
  }
  const condition = inputs[id].input;
  if (condition === null) return 0;
  return (CONDITIONS[id] as Readonly<Record<string, number>>)[condition] ?? 0;
}

function applies(id: IndicatorId, inputs: ScoringInputs): boolean {
  if (id === "G3") return inputs.tier !== "Micro A";
  if (id === "C1" || id === "C2" || id === "C3") return inputs.craftLed;
  return true;
}

function weighted<K extends string>(weights: Readonly<Record<K, number>>, value: (key: NoInfer<K>) => number): number {
  let sum = 0;
  for (const key of Object.keys(weights) as K[]) sum += value(key) * weights[key];
  return round(sum, 1);
}

export function calculateScore(raw: ScoringInputs): ScoreResult {
  const inputs = scoringInputsSchema.parse(raw);

  const indicators = {} as Record<IndicatorId, IndicatorScore | null>;
  const missingInputs: IndicatorId[] = [];
  const missingEvidence: IndicatorId[] = [];
  for (const id of INDICATORS) {
    if (!applies(id, inputs)) {
      indicators[id] = null;
      continue;
    }
    const { input, evidence: tag } = inputs[id];
    if (input === null) missingInputs.push(id);
    if (tag === null) missingEvidence.push(id);
    const ev: Evidence = tag ?? "None/Proxy";
    const rawValue = rawScore(id, inputs);
    const multiplier = EVIDENCE_MULTIPLIER[ev];
    indicators[id] = { raw: rawValue, evidence: ev, multiplier, effective: round(rawValue * multiplier, 1) };
  }
  const eff = (id: IndicatorId): number => indicators[id]?.effective ?? 0;

  const E = weighted(WEIGHTS.E, eff);
  const S = weighted(WEIGHTS.S, eff);
  const G = inputs.tier === "Micro A" ? weighted(WEIGHTS.G_MICRO_A, eff) : weighted(WEIGHTS.G, eff);
  const C = inputs.craftLed ? weighted(WEIGHTS.C, eff) : null;
  const pillars = { E, S, G, C };

  const impact =
    C === null
      ? weighted(WEIGHTS.IMPACT, (p) => pillars[p])
      : weighted(WEIGHTS.IMPACT_CRAFT, (p) => (p === "C" ? C : pillars[p]));
  const readiness = weighted(WEIGHTS.R, eff);

  const verified = RK2_INDICATORS.filter((id) => inputs[id].evidence === "Third-Party Verified").length;
  const RK2 = round((verified / RK2_INDICATORS.length) * 100, 0);
  const RK1 = Math.max(0, 100 - (inputs.rk1Deduction ?? 0));
  const RK3 = Math.max(0, 100 - (inputs.rk3Deduction ?? 0));
  const riskParts = { RK1, RK2, RK3 };
  const risk = { ...riskParts, score: weighted(WEIGHTS.RISK, (k) => riskParts[k]) };

  const final = weighted(WEIGHTS.FINAL, (k) => ({ impact, readiness, risk: risk.score })[k]);
  const band = bandFor(final);

  const intersection =
    inputs.craftLed &&
    inputs.materialInnovation &&
    eff("C1") >= INTERSECTION.C1 &&
    eff("E2") >= INTERSECTION.E2;

  return {
    frameworkVersion: FRAMEWORK_VERSION,
    tier: inputs.tier,
    indicators,
    pillars,
    impact,
    readiness,
    risk,
    final,
    band,
    intersection,
    confidence: RK2,
    missingInputs,
    missingEvidence,
    wageBelowMinimum: inputs.S3.input !== null && inputs.S3.input < 1,
  };
}
