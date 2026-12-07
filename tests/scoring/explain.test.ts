import { describe, expect, it } from "vitest";
import { scaleOf, weightOf } from "@/components/ScoreReview/explain";
import { INDICATORS } from "@/lib/scoring/calculate";
import { NUMBER_BANDS, TIERS } from "@/lib/scoring/framework";

describe("scaleOf", () => {
  it("has a step in words for every score each number scale can give", () => {
    for (const id of ["E1", "E2", "E4", "S1", "S2", "S3"] as const) {
      for (const v of [-5, 0, 0.5, 1, 1.1, 1.25, 1.4, 1.5, 2, 5, 9, 10, 11, 20, 25, 26, 40, 45, 50, 51, 60, 70, 75, 80, 90, 100, 150, 200, 201, 500]) {
        const scale = scaleOf(id, v);
        expect(scale?.steps[scale.current ?? -1]?.points, `${id} at ${String(v)}`).toBe(NUMBER_BANDS[id](v));
      }
    }
  });

  it("marks the chosen condition, and has none for the checklists", () => {
    const scale = scaleOf("E6", "Recyclable packaging");
    expect(scale?.steps[scale.current ?? -1]).toEqual({ label: "Recyclable packaging", points: 75 });
    expect(scaleOf("G1", 90)).toBeNull();
    expect(scaleOf("S2", null)?.current).toBeNull();
  });
});

describe("weightOf", () => {
  it("shares out Impact's 50 points and Readiness's 30 among the scores that count", () => {
    for (const tier of TIERS) {
      for (const craftLed of [false, true]) {
        const total = INDICATORS.reduce((sum, id) => sum + (weightOf(id, tier, craftLed)?.maxOfFinal ?? 0), 0);
        expect(total, `${tier}, craft-led ${String(craftLed)}`).toBeCloseTo(80, 0);
      }
    }
  });

  it("drops G3 for Micro A and the craft scores when not craft-led", () => {
    expect(weightOf("G3", "Micro A", false)).toBeNull();
    expect(weightOf("C1", "Small", false)).toBeNull();
    expect(weightOf("S2", "Small", false)).toMatchObject({ pillar: "S", inPillar: 0.25, maxOfFinal: 4.2, countsForReliability: true });
    expect(weightOf("R1", "Small", true)).toMatchObject({ pillar: "R", maxOfFinal: 9, countsForReliability: false });
  });
});
