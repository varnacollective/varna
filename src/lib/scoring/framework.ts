/**
 * The Sutra framework: every weight, band and condition the score uses,
 * copied from the formulas in Varna's backend workbook (sheets 2 and 3).
 * The calculator reads only this file, so a framework change is made here
 * and nowhere else, with a new FRAMEWORK_VERSION.
 */

export const FRAMEWORK_VERSION = "sutra-workbook-2026-12-04";

export const EVIDENCE = ["Third-Party Verified", "Self-Reported", "None/Proxy"] as const;
export type Evidence = (typeof EVIDENCE)[number];

/** Raw score × multiplier = effective score. No evidence tag counts as None/Proxy. */
export const EVIDENCE_MULTIPLIER: Readonly<Record<Evidence, number>> = {
  "Third-Party Verified": 1,
  "Self-Reported": 0.75,
  "None/Proxy": 0.5,
};

export const TIERS = ["Micro A", "Micro B", "Small", "Medium"] as const;
export type Tier = (typeof TIERS)[number];

/** R1–R3 share one scale. */
const MANAGEMENT = { "No system / no tracking": 20, "Informal / ad hoc": 50, "Regular and documented": 75, "Systematic and verified": 100 } as const;

/** Indicators answered with one condition, and the raw score of each wording. */
export const CONDITIONS = {
  E3: { "Landfill product": 20, "Recyclable only": 50, "Recyclable + take-back": 70, "Compostable / Upcyclable": 90, "Closed-loop circular model": 100 },
  E5: { "Hazardous chemicals": 20, "Partial substitution": 50, "Mostly safe inputs": 80, "Non-toxic production": 100 },
  E6: { "Conventional plastic": 20, "Reduced plastic": 50, "Recyclable packaging": 75, "Plastic-free packaging": 100 },
  S4: { "No system": 20, "Informal measures": 50, "Basic documented system": 75, "Strong H&S practices": 100 },
  G2: { "No policy": 20, "Informal commitment": 50, "Documented ethics process": 80, "Auditable governance system": 100 },
  C1: { "Craft-inspired only": 20, "Traditional techniques used": 60, "Artisan-led production": 80, "Authentic heritage craft preservation": 100 },
  C2: { "Common craft": 40, "Regional significance": 70, "Rare skill / endangered craft": 90, "GI-tagged / heritage preservation": 100 },
  C3: { "No connection": 20, "Located in vulnerable district": 60, "Supports vulnerable communities": 80, "Climate-resilience livelihood model": 100 },
  R1: MANAGEMENT,
  R2: MANAGEMENT,
  R3: MANAGEMENT,
  R4: { "No certifications": 20, "1–2 basic registrations": 40, "Multiple verified certifications": 75, "Comprehensive certification portfolio": 100 },
} as const;

export type ConditionIndicator = keyof typeof CONDITIONS;
export type Condition<I extends ConditionIndicator> = keyof (typeof CONDITIONS)[I] & string;

/**
 * Indicators answered with a number, and the raw score for it. Each band
 * keeps the workbook's exact edges (< or <=), since a value on an edge must
 * land where the workbook puts it.
 */
export const NUMBER_BANDS = {
  /** Carbon reduction % vs the conventional product (negative = worse). */
  E1: (v: number) => (v < 0 ? 10 : v <= 10 ? 30 : v <= 25 ? 50 : v <= 40 ? 65 : v <= 60 ? 80 : v <= 80 ? 90 : 100),
  /** % of product weight that is sustainable material. */
  E2: (v: number) => (v < 10 ? 20 : v <= 25 ? 40 : v <= 50 ? 60 : v <= 75 ? 80 : 100),
  /** Water reduction % per unit vs conventional. */
  E4: (v: number) => (v <= 0 ? 30 : v <= 20 ? 50 : v <= 50 ? 75 : 100),
  /** Total workers. */
  S1: (v: number) => (v === 0 ? 20 : v <= 10 ? 50 : v <= 50 ? 75 : v <= 200 ? 90 : 100),
  /** % of workers who are women (the women-led bonus is added separately). */
  S2: (v: number) => (v < 10 ? 20 : v <= 25 ? 40 : v <= 50 ? 70 : v <= 75 ? 90 : 100),
  /** Lowest wage paid ÷ statutory minimum wage. Below 1.0 is a risk flag. */
  S3: (v: number) => (v < 1 ? 0 : v === 1 ? 40 : v <= 1.25 ? 65 : v <= 1.5 ? 80 : 100),
  /** Legal-compliance checklist total (0–100). */
  G1: (v: number) => Math.min(100, v),
  /** Responsible-sourcing checklist total (0–100). Not assessed for Micro A. */
  G3: (v: number) => Math.min(100, v),
} as const;

export type NumberIndicator = keyof typeof NUMBER_BANDS;

export const WOMEN_LED_BONUS = 10;

/** Weights inside each block. */
export const WEIGHTS = {
  E: { E1: 0.3, E2: 0.25, E3: 0.2, E4: 0.1, E5: 0.1, E6: 0.05 },
  S: { S1: 0.3, S2: 0.25, S3: 0.25, S4: 0.2 },
  G: { G1: 0.4, G2: 0.35, G3: 0.25 },
  /** Micro A: G3 is not assessed. */
  G_MICRO_A: { G1: 0.55, G2: 0.45 },
  C: { C1: 0.4, C2: 0.35, C3: 0.25 },
  R: { R1: 0.3, R2: 0.25, R3: 0.2, R4: 0.25 },
  RISK: { RK1: 0.4, RK2: 0.35, RK3: 0.25 },
  /** Impact pillars: the workbook uses .333/.333/.334, not exact thirds. */
  IMPACT: { E: 0.333, S: 0.333, G: 0.334 },
  IMPACT_CRAFT: { E: 0.25, S: 0.25, G: 0.25, C: 0.25 },
  FINAL: { impact: 0.5, readiness: 0.3, risk: 0.2 },
} as const;

/** The indicators whose evidence counts towards RK2 (data reliability). */
export const RK2_INDICATORS = ["E1", "E2", "E3", "E4", "E5", "E6", "S1", "S2", "S3", "S4"] as const;

/** Bands by final score, highest first. The workbook prints "Varna Leader". */
export const BANDS = [
  { min: 85, band: "Sutra Leader" },
  { min: 70, band: "Advanced" },
  { min: 55, band: "Emerging" },
  { min: 40, band: "Foundational" },
  { min: -Infinity, band: "Not Ready" },
] as const;
export type Band = (typeof BANDS)[number]["band"];

/** Intersection Supplier: craft-led + material innovation, C1 ≥ 60 and E2 ≥ 70 (effective). */
export const INTERSECTION = { C1: 60, E2: 70 } as const;

/**
 * Tier by turnover (₹ crore). In every real assessment the tier follows
 * turnover; employees and years are only a check, flagged when they differ.
 */
export const TIER_LIMITS = [
  { tier: "Micro A", turnover: 3, employees: 20, years: 3 },
  { tier: "Micro B", turnover: 10, employees: 50, years: 7 },
  { tier: "Small", turnover: 100, employees: 200, years: 12 },
  { tier: "Medium", turnover: 500, employees: Infinity, years: Infinity },
] as const satisfies readonly { tier: Tier; turnover: number; employees: number; years: number }[];
