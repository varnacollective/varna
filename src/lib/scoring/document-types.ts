import type { IndicatorId } from "./calculate";

/**
 * The kinds of document a supplier sends, what each can prove, and how it is
 * graded: the manual's "which documents support which indicators" table.
 * The AI only names the kind and quotes the facts; this table (code) decides
 * which indicators a document supports.
 *
 * Grading class:
 * - government: a registration. A when a government body issued it.
 * - accredited: a certificate, test or verified study. A when an accredited
 *   certification body or lab issued it and the accreditation is shown.
 * - limited: third party but limited (consultant, NGO, artisan card): B.
 * - own: made by the business itself: C (Self-Reported at best).
 */
export type GradeClass = "government" | "accredited" | "limited" | "own";

export interface DocumentType {
  label: string;
  gradeClass: GradeClass;
  supports: readonly IndicatorId[];
  /** Registrations and memberships that run out: a missing expiry date is worth a note. */
  expires: boolean;
}

export const DOCUMENT_TYPES = {
  gst_registration: { label: "GST registration", gradeClass: "government", supports: ["G1", "R4"], expires: false },
  udyam_registration: { label: "Udyam registration", gradeClass: "government", supports: ["G1", "R4"], expires: false },
  company_registration: { label: "Certificate of Incorporation, IEC, trade licence or DPIIT", gradeClass: "government", supports: ["G1", "R4"], expires: false },
  cpcb_epr: { label: "CPCB EPR registration", gradeClass: "government", supports: ["G1", "E3", "R4"], expires: true },
  fssai: { label: "FSSAI licence or registration", gradeClass: "government", supports: ["G1", "E5", "R4"], expires: true },
  esi_epf: { label: "ESI or EPF registration or returns", gradeClass: "government", supports: ["S1", "G1"], expires: false },
  gi_certificate: { label: "GI registration or authorised-user certificate", gradeClass: "government", supports: ["C2"], expires: true },
  iso_14001: { label: "ISO 14001", gradeClass: "accredited", supports: ["R1", "R4"], expires: true },
  iso_45001: { label: "ISO 45001", gradeClass: "accredited", supports: ["S4", "R2", "R4"], expires: true },
  quality_certificate: { label: "ISO 9001, HACCP or GMP", gradeClass: "accredited", supports: ["R4", "G1"], expires: true },
  // Not in the manual's table: textile and product certificates our form asks for.
  material_certificate: { label: "GOTS, organic or similar material certificate", gradeClass: "accredited", supports: ["E2", "R4"], expires: true },
  chemical_certificate: { label: "OEKO-TEX or similar chemical-safety certificate", gradeClass: "accredited", supports: ["E5", "R4"], expires: true },
  bis_certificate: { label: "BIS certificate", gradeClass: "accredited", supports: ["G1", "R4"], expires: true },
  compostability_test: { label: "Compostability certificate or test", gradeClass: "accredited", supports: ["E3"], expires: false },
  biobased_carbon_test: { label: "Bio-based carbon test (ASTM D6866)", gradeClass: "accredited", supports: ["E2"], expires: false },
  recyclability_report: { label: "Recyclability report", gradeClass: "accredited", supports: ["E3", "E6"], expires: false },
  product_safety_test: { label: "Food-contact, migration, heavy-metal, PFAS or sensory test", gradeClass: "accredited", supports: ["E5", "G1"], expires: false },
  lca_verified: { label: "LCA, EPD or product carbon footprint", gradeClass: "accredited", supports: ["E1", "E4"], expires: false },
  carbon_consultant_report: { label: "Consultant or NGO carbon report, avoided-emissions or climate certificate", gradeClass: "limited", supports: ["E1", "E4"], expires: false },
  independent_audit: { label: "Independent social, ethics or governance audit", gradeClass: "accredited", supports: ["G2", "R3", "S3"], expires: true },
  social_certificate: { label: "Fair Trade, B Corp, SA8000, WFTO or similar", gradeClass: "accredited", supports: ["R4", "G2", "R3", "S3"], expires: true },
  artisan_id: { label: "Artisan ID card, Pehchaan card or Craftmark", gradeClass: "limited", supports: ["C1", "C3"], expires: true },
  own_study: { label: "Compost or field study run by the business", gradeClass: "own", supports: ["E3"], expires: false },
  electricity_bill: { label: "Electricity bill", gradeClass: "own", supports: ["E1", "R1"], expires: false },
  ethics_policy: { label: "Supplier code of conduct or ethics policy", gradeClass: "own", supports: ["G2", "G3", "R3"], expires: false },
  hr_policy: { label: "Employee handbook, HR policy or worker contracts", gradeClass: "own", supports: ["S2", "R2"], expires: false },
  payslips: { label: "Payslips or wage register", gradeClass: "own", supports: ["S3"], expires: false },
  impact_report: { label: "Impact summary or sustainability report", gradeClass: "own", supports: ["S1", "S2", "R1"], expires: false },
  production_media: { label: "Production photos or video", gradeClass: "own", supports: ["C1"], expires: false },
  other: { label: "Other document", gradeClass: "limited", supports: [], expires: false },
} as const satisfies Record<string, DocumentType>;

export type DocumentTypeId = keyof typeof DOCUMENT_TYPES;
export const DOCUMENT_TYPE_IDS = Object.keys(DOCUMENT_TYPES) as [DocumentTypeId, ...DocumentTypeId[]];
