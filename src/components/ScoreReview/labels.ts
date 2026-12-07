import type { IndicatorId } from "@/lib/scoring/calculate";

/** What each indicator measures, and what its input is, in plain words (from the scoring manual). */
export const INDICATOR_LABELS: Readonly<Record<IndicatorId, { name: string; ask: string; input: string }>> = {
  E1: { name: "Carbon reduction", ask: "How much less carbon than a normal product?", input: "% less carbon per unit than a conventional product" },
  E2: { name: "Sustainable material", ask: "How much of the product is sustainable material?", input: "% of product weight" },
  E3: { name: "Circularity", ask: "What happens to the product after use?", input: "End of life" },
  E4: { name: "Water reduction", ask: "How much less water than a normal product?", input: "% less water per unit than conventional" },
  E5: { name: "Chemical safety", ask: "Are the chemicals they use safe?", input: "Level" },
  E6: { name: "Packaging", ask: "How green is the packaging?", input: "Level" },
  S1: { name: "Employment", ask: "How many people does it give work to?", input: "Number of workers" },
  S2: { name: "Gender inclusion", ask: "How many of the workers are women?", input: "% of workers who are women" },
  S3: { name: "Wages", ask: "Do they pay above the minimum wage?", input: "Lowest wage ÷ minimum wage" },
  S4: { name: "Health and safety", ask: "Do they keep workers safe?", input: "Level" },
  G1: { name: "Legal compliance", ask: "Are they legally registered and compliant?", input: "Checklist points (0–100)" },
  G2: { name: "Ethics", ask: "Do they have an ethics policy, and is it checked?", input: "Level" },
  G3: { name: "Responsible sourcing", ask: "Do they know and check their own suppliers?", input: "Checklist points (0–100)" },
  C1: { name: "Craft authenticity", ask: "Is it real traditional craft?", input: "Level" },
  C2: { name: "Skill rarity and GI", ask: "How rare is the skill? Is it GI-tagged?", input: "Level" },
  C3: { name: "Climate-vulnerable livelihoods", ask: "Does it support people in climate-risk areas?", input: "Level" },
  R1: { name: "Environmental management", ask: "Do they manage their environmental impact?", input: "Level" },
  R2: { name: "Social management", ask: "Do they manage their workers' welfare?", input: "Level" },
  R3: { name: "Governance management", ask: "Do they manage ethics and sourcing?", input: "Level" },
  R4: { name: "Certifications", ask: "What certifications do they hold?", input: "Level" },
};

export const PILLARS: readonly { label: string; ids: readonly IndicatorId[] }[] = [
  { label: "Environmental", ids: ["E1", "E2", "E3", "E4", "E5", "E6"] },
  { label: "Social", ids: ["S1", "S2", "S3", "S4"] },
  { label: "Governance", ids: ["G1", "G2", "G3"] },
  { label: "Craft", ids: ["C1", "C2", "C3"] },
  { label: "Readiness", ids: ["R1", "R2", "R3", "R4"] },
];
