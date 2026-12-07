import type { IndicatorId } from "@/lib/scoring/calculate";

/**
 * The review follows the assessment form: one step per form section, with
 * the supplier's answers, the documents for that section, the checks, and
 * the scores the section feeds; then the summary and approval.
 */

export interface ReviewSection {
  id: string;
  /** The form section's number; null for the summary. */
  number: number | null;
  title: string;
  indicators: readonly IndicatorId[];
}

export const SUMMARY_ID = "summary";

export const REVIEW_SECTIONS: readonly ReviewSection[] = [
  { id: "s1", number: 1, title: "About the enterprise", indicators: ["S1", "S2"] },
  { id: "s2", number: 2, title: "Products", indicators: ["E2", "E3", "E6"] },
  { id: "s3", number: 3, title: "Environment", indicators: ["E1", "E4", "E5", "R1"] },
  { id: "s4", number: 4, title: "People and community", indicators: ["S3", "S4", "R2"] },
  { id: "s5", number: 5, title: "Sourcing and compliance", indicators: ["G1", "G2", "G3", "R3"] },
  { id: "s6", number: 6, title: "Craft and heritage", indicators: ["C1", "C2", "C3"] },
  { id: SUMMARY_ID, number: null, title: "Summary and approval", indicators: ["R4"] },
];

export const sectionOfIndicator = (id: string): string => REVIEW_SECTIONS.find((s) => (s.indicators as readonly string[]).includes(id))?.id ?? SUMMARY_ID;
