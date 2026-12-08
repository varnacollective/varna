import { describe, expect, it } from "vitest";
import { emptyProduct, PACKAGING_SUGGESTIONS } from "@/lib/assessment/products";
import { CRAFT_OPTION, GST_YES, SECTIONS, UDYAM_YES, type Answers } from "@/lib/assessment/questions";
import { calculateScore, INDICATORS, type ScoringInputs } from "@/lib/scoring/calculate";
import {
  CAPPING_CHEMICALS,
  CHEMICAL_LEVEL,
  ETHICS_LEVEL,
  PACKAGING_LEVEL,
  proposeFromAnswers,
  SAFETY_LEVEL,
  TURNOVER_TIER,
} from "@/lib/scoring/from-answers";

// A made-up supplier. The GSTIN is a made-up number that passes the check character.
const NOW = new Date("2026-12-05T00:00:00Z");
const VALID_GSTIN = "27ABCDE1234F1Z0";

const product = (over: Record<string, string>) => ({ ...emptyProduct(), ...over });

const base: Answers = {
  q1_3_year_founded: 2021,
  q1_9_gstin: VALID_GSTIN,
  q1_8_udyam: "UDYAM-MH-01-0000001",
  q1_10_description: ["Sustainable materials: our products are made from natural, recycled, or plant-based materials"],
  q1_11_women_owned: "No",
  q1_14_turnover: "₹3 crore to ₹10 crore per year",
  q1_15_workers_count: 40,
  q4_1_women_workers_count: 10,
  q2_products: [
    product({ name: "Tote", hero: "Yes", sustainable_pct: "80", packaging_type: "Cloth or jute" }),
    product({ name: "Pouch", sustainable_pct: "20", packaging_type: "Single-use plastic" }),
  ],
  q3_3_uses_chemicals: "Yes",
  q3_4_chemicals_list: ["Natural dyes (for example: indigo, turmeric, pomegranate rind, marigold, henna)"],
  q3_5_chemical_approach: "Everything we use is non-toxic and safe: we have completely moved away from harmful chemicals",
  q4_3_minimum_wage: "Yes",
  q4_4_esi_enrolled: "Yes: all our workers are enrolled in ESI",
  q4_5_worker_terms: "Yes: written contracts or HR policies that everyone gets when they join",
  q4_6_health_safety: "We have documented safety practices that workers follow regularly",
  q5_1_gst_registered: GST_YES,
  q5_2_udyam_registered: UDYAM_YES,
  q5_3_legal_cases: "No",
  q5_4_product_recalls: "No",
  q5_5_top_suppliers: [
    { name: "Cotton Co-op", location: "Wardha", supplies: "Cotton", isSelfSourced: false },
    { name: "Dye House", location: "Jaipur", supplies: "Indigo", isSelfSourced: false },
  ],
  q5_6_pay_suppliers_on_time: "Yes: we always pay on time or early",
  q5_7_sourcing_practice: "We have written criteria or an ethics or sourcing policy",
};

const propose = (over: Answers = {}) => proposeFromAnswers({ ...base, ...over }, NOW);

describe("proposeFromAnswers", () => {
  it("decides the clear-cut parts from the answers, each as a None/Proxy claim with its source", () => {
    const p = propose();
    expect(p.tier).toEqual({ tier: "Micro B", mismatches: [] });
    expect([p.craftLed, p.materialInnovation, p.womenLed]).toEqual([false, false, false]);
    expect(p.indicators.E2).toMatchObject({ input: 80, evidence: "None/Proxy", sources: ["q2_products[0].sustainable_pct"] });
    expect(p.indicators.E6?.input).toBe("Plastic-free packaging");
    expect(p.indicators.E5?.input).toBe("Non-toxic production");
    expect(p.indicators.S1?.input).toBe(40);
    expect(p.indicators.S2?.input).toBe(25);
    expect(p.indicators.S3).toMatchObject({ input: 1.05, evidence: "None/Proxy" });
    expect(p.indicators.S4?.input).toBe("Basic documented system");
    expect(p.indicators.G1?.input).toBe(90);
    expect(p.indicators.G2?.input).toBe("Documented ethics process");
    expect(p.indicators.G3?.input).toBe(75);
    expect(p.indicators.E1?.input).toBeNull();
    expect(p.indicators.E4).toMatchObject({ input: 0, evidence: "None/Proxy" });
    expect(p.deductions).toEqual([]);
    expect(p.flags).toEqual([]);
  });

  it("flags a craft-led business that names no craft form", () => {
    const craft = { q1_10_description: [CRAFT_OPTION] };
    expect(propose(craft).flags).toContain("Craft-led: ticked in 1.10, but no craft form is named in 6.1; check it really is craft.");
    expect(propose({ ...craft, q6_1_craft_forms: "Bagru block printing" }).flags.some((f) => f.startsWith("Craft-led"))).toBe(false);
  });

  it("feeds the calculator: answers-only proposals produce a valid score", () => {
    const p = propose();
    const inputs = {
      tier: p.tier.tier ?? "Micro A",
      craftLed: p.craftLed,
      materialInnovation: p.materialInnovation,
      womenLed: p.womenLed,
      ...Object.fromEntries(
        INDICATORS.map((id) => [id, { input: p.indicators[id]?.input ?? null, evidence: p.indicators[id]?.evidence ?? null }]),
      ),
      rk1Deduction: null,
      rk3Deduction: null,
    } as ScoringInputs;
    expect(() => calculateScore(inputs)).not.toThrow();
  });

  it("flags a tier where headcount points elsewhere", () => {
    const p = propose({ q1_14_turnover: "Up to ₹3 crore per year", q1_15_workers_count: 28 });
    expect(p.tier.tier).toBe("Micro A");
    expect(p.flags.some((f) => f.startsWith("Tier:"))).toBe(true);
    expect(p.indicators.G3).toBeUndefined();
  });

  it("doesn't flag a tier mismatch that can't change the score", () => {
    const p = propose({ q1_14_turnover: "₹3 crore to ₹10 crore per year", q1_3_year_founded: 1990 });
    expect(p.tier.tier).toBe("Micro B");
    expect(p.flags.some((f) => f.startsWith("Tier:"))).toBe(false);
  });

  it("caps \"non-toxic\" at Mostly safe inputs when adhesives or preservatives are listed", () => {
    const p = propose({ q3_4_chemicals_list: ["Preservatives or stabilisers"] });
    expect(p.indicators.E5?.input).toBe("Mostly safe inputs");
  });

  it("proposes deductions for a person to confirm", () => {
    const p = propose({
      q5_3_legal_cases: "Yes",
      q5_2_udyam_registered: "No: not registered yet",
      q4_3_minimum_wage: "No",
      q3_5_chemical_approach: "We use some chemicals that could be harmful and we do not have specific controls in place",
      q2_products: [product({ hero: "Yes", packaging_type: "Single-use plastic" })],
    });
    expect(p.deductions.map((d) => `${d.block} ${String(d.points)}`).sort()).toEqual(
      ["RK1 15", "RK1 20", "RK1 40", "RK3 20", "RK3 40"].sort(),
    );
    expect(p.indicators.S3?.input).toBeNull();
    expect(p.flags.some((f) => f.includes("Hard stop"))).toBe(true);
    expect(p.indicators.G1?.input).toBe(40); // GST 25 + labour 15
  });

  it("spots a CIN typed in the GSTIN field", () => {
    const p = propose({ q1_9_gstin: "U74993KA2019PTC000000" });
    expect(p.flags).toContain("G1: the GSTIN field holds a CIN, not a GSTIN.");
    expect(p.checklists.G1[0]?.points).toBe(0);
  });

  it("treats \"Confidential\" suppliers as not named", () => {
    const p = propose({ q5_5_top_suppliers: [{ name: "Confidential", location: "", isSelfSourced: false }] });
    expect(p.indicators.G3?.input).toBe(20);
    expect(p.deductions).toMatchObject([{ block: "RK3", label: "Untraceable sources", points: 25 }]);
  });

  it("takes part of the untraceable deduction when some suppliers lack a place", () => {
    const p = propose({
      q5_5_top_suppliers: [
        { name: "Cotton Co-op", location: "Wardha", isSelfSourced: false },
        { name: "Dye House", location: "", isSelfSourced: false },
        { name: "", location: "", isSelfSourced: true },
      ],
    });
    expect(p.deductions).toMatchObject([{ block: "RK3", points: 15, reason: "Only 2 of 3 main suppliers named with a place." }]);
  });

  it("asks for the main product when several exist and none is marked", () => {
    const p = propose({ q2_products: [product({ sustainable_pct: "50" }), product({ sustainable_pct: "10" })] });
    expect(p.indicators.E2?.input).toBeNull();
    expect(p.flags.some((f) => f.startsWith("Products:"))).toBe(true);
  });

  it("marks craft and women-led enterprises", () => {
    const p = propose({ q1_10_description: [CRAFT_OPTION], q1_11_women_owned: "Both: owned and led by women" });
    expect(p.craftLed).toBe(true);
    expect(p.womenLed).toBe(true);
  });
});

describe("answer options → framework levels", () => {
  const optionsOf = (key: string): string[] => {
    for (const section of SECTIONS) for (const q of section.questions) {
      if (q.key === key && "options" in q) return q.options.map((o) => (typeof o === "string" ? o : o.value));
    }
    throw new Error(`no options for ${key}`);
  };

  it.each([
    ["q1_14_turnover", TURNOVER_TIER],
    ["q3_5_chemical_approach", CHEMICAL_LEVEL],
    ["q4_6_health_safety", SAFETY_LEVEL],
    ["q5_7_sourcing_practice", ETHICS_LEVEL],
  ] as const)("maps every option of %s", (key, map) => {
    expect(Object.keys(map).sort()).toEqual([...optionsOf(key)].sort());
  });

  it("maps every packaging suggestion and knows every capping chemical", () => {
    expect(Object.keys(PACKAGING_LEVEL).sort()).toEqual([...PACKAGING_SUGGESTIONS].sort());
    const chemicals = optionsOf("q3_4_chemicals_list");
    for (const c of CAPPING_CHEMICALS) expect(chemicals).toContain(c);
  });
});
