import { describe, expect, it } from "vitest";
import { emptyProduct } from "@/lib/assessment/products";
import { GST_YES, UDYAM_YES, type Answers } from "@/lib/assessment/questions";
import { assemble, scoreOf, ScoringEdits, withEdits } from "@/lib/scoring/assemble";
import { manualResult } from "@/lib/scoring/registry";

// A made-up supplier only.
const NOW = new Date("2026-12-05T00:00:00Z");
const GSTIN = "27AAACE1234F1Z6";
const answers: Answers = {
  q1_1_legal_name: "Example Crafts Private Limited",
  q1_3_year_founded: 2021,
  q1_5_state: "Maharashtra",
  q1_9_gstin: GSTIN,
  q1_14_turnover: "₹3 crore to ₹10 crore per year",
  q1_15_workers_count: 30,
  q4_1_women_workers_count: 12,
  q2_products: [{ ...emptyProduct(), name: "Tote", hero: "Yes", sustainable_pct: "80", packaging_type: "Cloth or jute" }],
  q4_3_minimum_wage: "No",
  q5_1_gst_registered: GST_YES,
  q5_2_udyam_registered: UDYAM_YES,
  q5_3_legal_cases: "No",
};

const run = (over: Partial<Parameters<typeof assemble>[0]> = {}) => assemble({ answers, exams: [], judgement: null, registryResults: [], edits: {}, now: NOW, ...over });

describe("assemble", () => {
  it("puts the review together from the answers alone, hard stops first", () => {
    const a = run();
    expect(a.score?.tier).toBe("Micro B");
    expect(a.lookups.map((l) => l.number)).toEqual([GSTIN]);
    expect(a.hardStops).toHaveLength(1);
    expect(a.flags[0]).toContain("Hard stop");
    expect(a.flags.some((f) => f.startsWith("The AI judgements"))).toBe(true);
    expect(a.proposed.indicators.E2).toEqual({ input: 80, evidence: "None/Proxy" });
    expect(a.proposed.rk1Deduction).toBe(20);
  });

  it("fails documents a registry check contradicts", () => {
    const lookup = run().lookups[0];
    if (!lookup) throw new Error("no lookup");
    const a = run({ registryResults: [manualResult(lookup, "cancelled", "reviewer", null, NOW)] });
    expect(a.hardStops.some((f) => f.startsWith("Hard stop: GST portal says cancelled"))).toBe(true);
  });

  it("applies the reviewer's edits on top of the proposal", () => {
    const edits = ScoringEdits.parse({ tier: "Small", indicators: { E2: { input: 50, evidence: "Self-Reported" } }, rk1Deduction: 0 });
    const a = run({ edits });
    expect(a.inputs.tier).toBe("Small");
    expect(a.inputs.indicators.E2).toEqual({ input: 50, evidence: "Self-Reported" });
    expect(a.score?.risk.RK1).toBe(100);
    expect(a.score?.indicators.E2?.effective).toBe(45);
  });

  it("gives no score until the tier is set, and rejects invalid inputs", () => {
    const a = run({ answers: { ...answers, q1_14_turnover: "" } });
    expect(a.score).toBeNull();
    expect(a.inputProblems).toEqual(["Set the tier: there is no turnover answer."]);
    const bad = scoreOf(withEdits(a.proposed, { tier: "Micro A", indicators: { E3: { input: "Very green", evidence: null } } }));
    expect(bad.score).toBeNull();
    expect(bad.problems[0]).toContain("E3");
  });
});
