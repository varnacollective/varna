import { TIER_LIMITS, type Tier } from "./framework";

export interface TierProposal {
  /** From turnover; `null` when turnover is unknown or above the Medium limit. */
  tier: Tier | null;
  /** Tiers that employees or years point to, when they differ from the proposal. */
  mismatches: { by: "employees" | "years"; tier: Tier | null }[];
}

function tierFor(value: number, key: "turnover" | "employees" | "years"): Tier | null {
  return TIER_LIMITS.find((limit) => value <= limit[key])?.tier ?? null;
}

/**
 * Proposes the tier from turnover (₹ crore), as in every real assessment so
 * far; employees and years operating are only checks, reported when they
 * point to another tier. A person confirms or overrides the tier.
 */
export function proposeTier(facts: { turnoverCrore: number | null; employees: number | null; years: number | null }): TierProposal {
  const tier = facts.turnoverCrore === null ? null : tierFor(facts.turnoverCrore, "turnover");
  const mismatches: TierProposal["mismatches"] = [];
  for (const by of ["employees", "years"] as const) {
    const value = facts[by];
    if (value === null || tier === null) continue;
    const other = tierFor(value, by);
    if (other !== tier) mismatches.push({ by, tier: other });
  }
  return { tier, mismatches };
}
