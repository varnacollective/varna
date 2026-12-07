import type { IndicatorId } from "@/lib/scoring/calculate";
import { CONDITIONS, NUMBER_BANDS, RK2_INDICATORS, WEIGHTS, type Tier } from "@/lib/scoring/framework";

/**
 * How a score is worked out, in plain words, for the review page: each
 * indicator's scale, its weight, and what it can add to the final score.
 * Everything is read from the framework, so it can't drift from the calculator.
 */

export interface ScaleStep {
  label: string;
  points: number;
}

/** The number scales in words, in the framework's order (each step is checked in turn). */
const NUMBER_SCALES: Readonly<Record<Exclude<keyof typeof NUMBER_BANDS, "G1" | "G3">, readonly ScaleStep[]>> = {
  E1: [
    { label: "Worse than conventional (below 0%)", points: 10 },
    { label: "Up to 10% less", points: 30 },
    { label: "Up to 25% less", points: 50 },
    { label: "Up to 40% less", points: 65 },
    { label: "Up to 60% less", points: 80 },
    { label: "Up to 80% less", points: 90 },
    { label: "More than 80% less", points: 100 },
  ],
  E2: [
    { label: "Below 10%", points: 20 },
    { label: "10% to 25%", points: 40 },
    { label: "Up to 50%", points: 60 },
    { label: "Up to 75%", points: 80 },
    { label: "More than 75%", points: 100 },
  ],
  E4: [
    { label: "No reduction (0% or below)", points: 30 },
    { label: "Up to 20% less", points: 50 },
    { label: "Up to 50% less", points: 75 },
    { label: "More than 50% less", points: 100 },
  ],
  S1: [
    { label: "No workers", points: 20 },
    { label: "1 to 10", points: 50 },
    { label: "11 to 50", points: 75 },
    { label: "51 to 200", points: 90 },
    { label: "More than 200", points: 100 },
  ],
  S2: [
    { label: "Below 10% women", points: 20 },
    { label: "10% to 25%", points: 40 },
    { label: "Up to 50%", points: 70 },
    { label: "Up to 75%", points: 90 },
    { label: "More than 75%", points: 100 },
  ],
  S3: [
    { label: "Below minimum wage (under 1.0)", points: 0 },
    { label: "Exactly minimum wage (1.0)", points: 40 },
    { label: "Up to 1.25 × minimum", points: 65 },
    { label: "Up to 1.5 × minimum", points: 80 },
    { label: "More than 1.5 × minimum", points: 100 },
  ],
};

/** An indicator's scale, with the step its input lands on; null for the checklists (G1, G3). */
export function scaleOf(id: IndicatorId, input: number | string | null): { steps: readonly ScaleStep[]; current: number | null } | null {
  if (id in CONDITIONS) {
    const table = CONDITIONS[id as keyof typeof CONDITIONS] as Readonly<Record<string, number>>;
    const steps = Object.entries(table).map(([label, points]) => ({ label, points }));
    return { steps, current: typeof input === "string" ? steps.findIndex((s) => s.label === input) : null };
  }
  if (id === "G1" || id === "G3") return null;
  const key = id as keyof typeof NUMBER_SCALES;
  const steps = NUMBER_SCALES[key];
  if (typeof input !== "number") return { steps, current: null };
  const points = NUMBER_BANDS[key](input);
  return { steps, current: steps.findIndex((s) => s.points === points) };
}

const PILLAR_OF: Readonly<Record<string, "E" | "S" | "G" | "C" | "R">> = { E: "E", S: "S", G: "G", C: "C", R: "R" };
export const PILLAR_NAMES = { E: "Environment", S: "Social", G: "Governance", C: "Craft", R: "Readiness" } as const;

export interface Weight {
  pillar: keyof typeof PILLAR_NAMES;
  /** Share of its pillar (0–1). */
  inPillar: number;
  /** The most it can add to the final score out of 100. */
  maxOfFinal: number;
  /** Third-party proof here also raises Data reliability (RK2, in Risk). */
  countsForReliability: boolean;
}

/** An indicator's weight in its pillar and in the final score; null when it isn't scored. */
export function weightOf(id: IndicatorId, tier: Tier | null, craftLed: boolean): Weight | null {
  const pillar = PILLAR_OF[id.charAt(0)];
  if (!pillar) return null;
  if (pillar === "C" && !craftLed) return null;
  if (id === "G3" && tier === "Micro A") return null;
  const table: Readonly<Record<string, number>> = pillar === "G" && tier === "Micro A" ? WEIGHTS.G_MICRO_A : WEIGHTS[pillar];
  const inPillar = table[id] ?? 0;
  const pillarShare =
    pillar === "R" ? WEIGHTS.FINAL.readiness : WEIGHTS.FINAL.impact * (craftLed ? WEIGHTS.IMPACT_CRAFT[pillar] : pillar === "C" ? 0 : WEIGHTS.IMPACT[pillar]);
  return {
    pillar,
    inPillar,
    maxOfFinal: Math.round(inPillar * pillarShare * 1000) / 10,
    countsForReliability: (RK2_INDICATORS as readonly string[]).includes(id),
  };
}

export const percent = (share: number) => `${String(Math.round(share * 1000) / 10)}%`;
