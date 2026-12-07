import type { IndicatorId } from "@/lib/scoring/calculate";

/** What each indicator measures, and what its input is, in plain words (from the scoring manual). */
export const INDICATOR_LABELS: Readonly<Record<IndicatorId, { name: string; input: string }>> = {
  E1: { name: "Carbon reduction", input: "% less carbon per unit than a conventional product" },
  E2: { name: "Sustainable material", input: "% of product weight" },
  E3: { name: "Circularity", input: "End of life" },
  E4: { name: "Water reduction", input: "% less water per unit than conventional" },
  E5: { name: "Chemical safety", input: "Level" },
  E6: { name: "Packaging", input: "Level" },
  S1: { name: "Employment", input: "Number of workers" },
  S2: { name: "Gender inclusion", input: "% of workers who are women" },
  S3: { name: "Wages", input: "Lowest wage ÷ minimum wage" },
  S4: { name: "Health and safety", input: "Level" },
  G1: { name: "Legal compliance", input: "Checklist points (0–100)" },
  G2: { name: "Ethics", input: "Level" },
  G3: { name: "Responsible sourcing", input: "Checklist points (0–100)" },
  C1: { name: "Craft authenticity", input: "Level" },
  C2: { name: "Skill rarity and GI", input: "Level" },
  C3: { name: "Climate-vulnerable livelihoods", input: "Level" },
  R1: { name: "Environmental management", input: "Level" },
  R2: { name: "Social management", input: "Level" },
  R3: { name: "Governance management", input: "Level" },
  R4: { name: "Certifications", input: "Level" },
};

export const PILLARS: readonly { label: string; ids: readonly IndicatorId[] }[] = [
  { label: "Environmental", ids: ["E1", "E2", "E3", "E4", "E5", "E6"] },
  { label: "Social", ids: ["S1", "S2", "S3", "S4"] },
  { label: "Governance", ids: ["G1", "G2", "G3"] },
  { label: "Craft", ids: ["C1", "C2", "C3"] },
  { label: "Readiness", ids: ["R1", "R2", "R3", "R4"] },
];
