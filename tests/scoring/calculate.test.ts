import { describe, expect, it } from "vitest";
import { bandFor, calculateScore, INDICATORS, type ScoringInputs } from "@/lib/scoring/calculate";
import { round } from "@/lib/scoring/round";
import { proposeTier } from "@/lib/scoring/tier";

// Made-up suppliers only. Expected numbers are worked by hand from the
// workbook formulas (see the comments next to each).

const empty = { input: null, evidence: null };

function blank(over: Partial<ScoringInputs> = {}): ScoringInputs {
  return {
    tier: "Small",
    craftLed: false,
    materialInnovation: false,
    womenLed: false,
    ...(Object.fromEntries(INDICATORS.map((id) => [id, empty])) as Pick<ScoringInputs, (typeof INDICATORS)[number]>),
    rk1Deduction: null,
    rk3Deduction: null,
    ...over,
  };
}

const supplier = blank({
  E1: { input: 30, evidence: "Self-Reported" }, // 65 × .75 = 48.8
  E2: { input: 60, evidence: "Third-Party Verified" }, // 80
  E3: { input: "Recyclable only", evidence: "None/Proxy" }, // 25
  // E4 missing: blank counts as 0% → 30 × .5 = 15
  E5: { input: "Partial substitution", evidence: "Self-Reported" }, // 37.5
  E6: { input: "Plastic-free packaging", evidence: "Third-Party Verified" }, // 100
  S1: { input: 12, evidence: "Self-Reported" }, // 75 × .75 = 56.3
  S2: { input: 30, evidence: "Third-Party Verified" }, // 70
  S3: { input: 1.3, evidence: "Self-Reported" }, // 80 × .75 = 60
  S4: { input: "Informal measures", evidence: "None/Proxy" }, // 25
  G1: { input: 75, evidence: "Third-Party Verified" }, // 75
  G2: { input: "Informal commitment", evidence: "Self-Reported" }, // 37.5
  G3: { input: 50, evidence: "Self-Reported" }, // 37.5
  R1: { input: "Regular and documented", evidence: "Self-Reported" }, // 56.3
  R2: { input: "Informal / ad hoc", evidence: "None/Proxy" }, // 25
  R3: { input: "Systematic and verified", evidence: "Third-Party Verified" }, // 100
  R4: { input: "1–2 basic registrations", evidence: "Third-Party Verified" }, // 40
  rk1Deduction: 20,
});

describe("calculateScore", () => {
  it("scores a full supplier exactly as the workbook does", () => {
    const r = calculateScore(supplier);
    expect(r.indicators.E1?.effective).toBe(48.8);
    expect(r.indicators.S1?.effective).toBe(56.3);
    // .3×48.8 + .25×80 + .2×25 + .1×15 + .1×37.5 + .05×100 = 49.89
    expect(r.pillars).toEqual({ E: 49.9, S: 54.4, G: 52.5, C: null });
    // .333×49.9 + .333×54.4 + .334×52.5 = 52.27
    expect(r.impact).toBe(52.3);
    expect(r.readiness).toBe(53.1);
    // E2, E6 and S2 third-party verified: 3 of 10
    expect(r.risk).toEqual({ RK1: 80, RK2: 30, RK3: 100, score: 67.5 });
    // .5×52.3 + .3×53.1 + .2×67.5 = 55.58
    expect(r.final).toBe(55.6);
    expect(r.band).toBe("Emerging");
    expect(r.confidence).toBe(30);
    expect(r.missingInputs).toEqual(["E4"]);
    expect(r.missingEvidence).toEqual(["E4"]);
    expect(r.wageBelowMinimum).toBe(false);
    expect(r.intersection).toBe(false);
    expect(r.indicators.C1).toBeNull();
  });

  it("scores blanks the way the workbook does, and lists them as missing", () => {
    const r = calculateScore(blank());
    // Blank numbers count as 0: E1 30, E2 20, E4 30, S1 20, S2 20, S3 0, all at None/Proxy.
    expect(r.indicators.E1?.effective).toBe(15);
    expect(r.indicators.E2?.effective).toBe(10);
    expect(r.indicators.E4?.effective).toBe(15);
    expect(r.indicators.S1?.effective).toBe(10);
    expect(r.indicators.S3?.effective).toBe(0);
    // Blank conditions score 0.
    expect(r.indicators.E3?.effective).toBe(0);
    expect(r.indicators.R1?.effective).toBe(0);
    expect(r.pillars).toEqual({ E: 8.5, S: 5.5, G: 0, C: null });
    expect(r.risk).toEqual({ RK1: 100, RK2: 0, RK3: 100, score: 65 });
    expect(r.final).toBe(15.4);
    expect(r.band).toBe("Not Ready");
    expect(r.missingInputs).toHaveLength(17);
    expect(r.wageBelowMinimum).toBe(false);
  });

  it("drops G3 for Micro A and weights G1/G2 55/45", () => {
    const r = calculateScore({
      ...supplier,
      tier: "Micro A",
      G3: { input: 100, evidence: "Third-Party Verified" },
    });
    expect(r.indicators.G3).toBeNull();
    expect(r.pillars.G).toBe(round(75 * 0.55 + 37.5 * 0.45, 1));
  });

  it("adds the cultural pillar for craft-led suppliers and splits Impact four ways", () => {
    const r = calculateScore({
      ...supplier,
      craftLed: true,
      C1: { input: "Artisan-led production", evidence: "Third-Party Verified" }, // 80
      C2: { input: "GI-tagged / heritage preservation", evidence: "Third-Party Verified" }, // 100
      C3: { input: "Located in vulnerable district", evidence: "Self-Reported" }, // 45
    });
    // .4×80 + .35×100 + .25×45 = 78.25
    expect(r.pillars.C).toBe(78.3);
    expect(r.impact).toBe(round((49.9 + 54.4 + 52.5 + 78.3) * 0.25, 1));
  });

  it("scores a craft-led supplier's blank cultural inputs as 0, not as not applicable", () => {
    const r = calculateScore({ ...supplier, craftLed: true });
    expect(r.indicators.C1?.effective).toBe(0);
    expect(r.pillars.C).toBe(0);
    expect(r.missingInputs).toEqual(["E4", "C1", "C2", "C3"]);
  });

  it("caps gender at 100 with the women-led bonus", () => {
    const r = calculateScore({ ...supplier, womenLed: true, S2: { input: 80, evidence: "Third-Party Verified" } });
    expect(r.indicators.S2?.raw).toBe(100);
    const lower = calculateScore({ ...supplier, womenLed: true, S2: { input: 30, evidence: "Third-Party Verified" } });
    expect(lower.indicators.S2?.raw).toBe(80);
  });

  it("flags an Intersection Supplier: craft-led, material innovation, C1 ≥ 60, E2 ≥ 70", () => {
    const base = {
      ...supplier,
      craftLed: true,
      materialInnovation: true,
      C1: { input: "Traditional techniques used", evidence: "Third-Party Verified" }, // 60
      E2: { input: 60, evidence: "Third-Party Verified" }, // 80
    } as const satisfies ScoringInputs;
    expect(calculateScore(base).intersection).toBe(true);
    expect(calculateScore({ ...base, materialInnovation: false }).intersection).toBe(false);
    // C1 at Self-Reported: 45 < 60
    expect(calculateScore({ ...base, C1: { ...base.C1, evidence: "Self-Reported" } }).intersection).toBe(false);
  });

  it("keeps the workbook's band edges", () => {
    const e1 = (input: number) => calculateScore({ ...supplier, E1: { input, evidence: "Third-Party Verified" } }).indicators.E1?.raw;
    expect([e1(-1), e1(0), e1(10), e1(10.5), e1(80), e1(81)]).toEqual([10, 30, 30, 50, 90, 100]);
    const s3 = (input: number) => calculateScore({ ...supplier, S3: { input, evidence: "Third-Party Verified" } });
    expect(s3(0.99).indicators.S3?.raw).toBe(0);
    expect(s3(0.99).wageBelowMinimum).toBe(true);
    expect(s3(1).indicators.S3?.raw).toBe(40);
    expect(s3(1.25).indicators.S3?.raw).toBe(65);
    const s1 = (input: number) => calculateScore({ ...supplier, S1: { input, evidence: "Third-Party Verified" } }).indicators.S1?.raw;
    expect([s1(0), s1(1), s1(50), s1(201)]).toEqual([20, 50, 75, 100]);
  });

  it("never lets a deduction push risk below 0 parts", () => {
    const r = calculateScore({ ...supplier, rk1Deduction: 100, rk3Deduction: 100 });
    expect(r.risk.RK1).toBe(0);
    expect(r.risk.RK3).toBe(0);
  });

  it("rejects inputs the workbook would mis-score", () => {
    const bad = (over: object) => () => calculateScore({ ...supplier, ...over });
    expect(bad({ E3: { input: "Compostable", evidence: null } })).toThrow();
    expect(bad({ E2: { input: 120, evidence: null } })).toThrow();
    expect(bad({ S1: { input: 2.5, evidence: null } })).toThrow();
    expect(bad({ rk1Deduction: 140 })).toThrow();
    expect(bad({ E1: { input: 5, evidence: "Verified" } })).toThrow();
    expect(bad({ extra: true })).toThrow();
  });
});

describe("bandFor", () => {
  it("uses the band edges", () => {
    expect([85, 84.9, 70, 69.9, 55, 54.9, 40, 39.9].map(bandFor)).toEqual([
      "Sutra Leader", "Advanced", "Advanced", "Emerging", "Emerging", "Foundational", "Foundational", "Not Ready",
    ]);
  });
});

describe("round", () => {
  it("rounds halves away from zero, like Excel", () => {
    expect(round(65 * 0.75, 1)).toBe(48.8);
    expect(round(1.005, 2)).toBe(1.01);
    expect(round(15.35, 1)).toBe(15.4);
    expect(round(-2.5, 0)).toBe(-3);
    expect(round(0, 1)).toBe(0);
  });
});

describe("proposeTier", () => {
  it("follows turnover and reports when headcount or age point elsewhere", () => {
    expect(proposeTier({ turnoverCrore: 2, employees: 28, years: 2 })).toEqual({
      tier: "Micro A",
      mismatches: [{ by: "employees", tier: "Micro B" }],
    });
    expect(proposeTier({ turnoverCrore: 10, employees: null, years: null })).toEqual({ tier: "Micro B", mismatches: [] });
    expect(proposeTier({ turnoverCrore: 50, employees: 120, years: 9 })).toEqual({ tier: "Small", mismatches: [] });
  });

  it("proposes no tier without turnover or above the Medium limit", () => {
    expect(proposeTier({ turnoverCrore: null, employees: 10, years: 1 }).tier).toBeNull();
    expect(proposeTier({ turnoverCrore: 600, employees: 10, years: 1 }).tier).toBeNull();
  });
});
