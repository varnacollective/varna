import { slotOf } from "@/lib/assessment/documents";
import type { IndicatorId } from "@/lib/scoring/calculate";
import type { DocumentTypeId } from "@/lib/scoring/document-types";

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

/** Upload slots shown in a different section from their number. */
const SLOT_SECTION: Readonly<Record<string, string>> = {
  "5.9_gst_certificate": "s1",
  "5.9_udyam_certificate": "s1",
  "7.8_gov_registrations": "s1",
  "7.2b_sustainability_report": "s3",
};

/** The section an uploaded file belongs in, from the slot it was uploaded to. */
export function sectionOfUpload(questionRef: string | null): string {
  const slot = slotOf(questionRef);
  const ref = slot?.ref ?? questionRef ?? "";
  const mapped = SLOT_SECTION[ref];
  if (mapped) return mapped;
  const n = /^(\d)\./.exec(ref)?.[1];
  return n && REVIEW_SECTIONS.some((s) => s.id === `s${n}`) ? `s${n}` : SUMMARY_ID;
}

/** Where a document claimed in the answers but not uploaded is listed. */
export function sectionOfClaim(type: DocumentTypeId): string {
  switch (type) {
    case "gst_registration":
    case "udyam_registration":
    case "company_registration":
      return "s1";
    case "iso_14001":
    case "material_certificate":
    case "chemical_certificate":
    case "lca_verified":
    case "carbon_consultant_report":
      return "s3";
    case "iso_45001":
    case "social_certificate":
      return "s4";
    case "independent_audit":
    case "ethics_policy":
    case "bis_certificate":
      return "s5";
    case "gi_certificate":
    case "artisan_id":
      return "s6";
    default:
      return SUMMARY_ID;
  }
}

/**
 * The section a flag belongs to, from how it starts ("E3: …", "Tier: …").
 * null = shown elsewhere already (on its document card).
 */
export function sectionOfFlag(flag: string): string | null {
  const f = flag.replace(/^Hard stop: /, "");
  const indicator = /^([ECSGR]\d)\b/.exec(f)?.[1];
  if (indicator) return sectionOfIndicator(indicator);
  if (/^(Tier|Craft-led|ID check|GST portal|Udyam portal|FSSAI FoSCoS|MCA master data)\b/.test(f)) return "s1";
  if (/^Products\b/.test(f)) return "s2";
  if (/^Claimed, not received\b/.test(f)) return null;
  if (/^[^:]+\.[a-z0-9]{2,5} \(/i.test(f)) return null;
  return SUMMARY_ID;
}
