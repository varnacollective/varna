import { CRAFTMARK_YES, ENV_CERTS, GI_YES, GST_YES, PEHCHAAN_YES, SOCIAL_CERTS, UDYAM_YES, type Answers } from "@/lib/assessment/questions";
import { INDICATORS, type IndicatorId } from "./calculate";
import { DOCUMENT_TYPES, type DocumentTypeId } from "./document-types";
import type { Evidence } from "./framework";
import { CHEMICAL_LEVEL, type AnswerProposals, type ChecklistPart, type Proposal } from "./from-answers";
import type { RegisterRow } from "./register";

/**
 * Step 2 of scoring a supplier: the document register meets the answers.
 * - Claims with no document behind them become grade D rows ("claimed, not
 *   received") and flags.
 * - Each indicator's evidence comes from the best document that directly
 *   supports it: A → Third-Party Verified, C → Self-Reported. A grade B
 *   document has no fixed weight: it is listed for a person to decide.
 *   Evidence is only ever raised by documents, never lowered.
 * - G1's GST and Udyam points need the registration seen (grade A).
 * - G2 "independently verified" needs an audit or certificate seen.
 */

export interface EvidenceSuggestion {
  evidence: Evidence;
  /** The documents behind it (register rows). */
  rows: RegisterRow[];
  /** Grade B documents that could support it: a person decides their weight. */
  toDecide: RegisterRow[];
}

export interface DocumentResult {
  register: RegisterRow[];
  /** The answer proposals with document evidence applied. */
  proposals: AnswerProposals;
  /** Evidence the documents support, for every indicator (the AI step uses it for the rest). */
  evidence: Record<IndicatorId, EvidenceSuggestion>;
}

interface Claim {
  claimed: boolean;
  what: string;
  types: readonly DocumentTypeId[];
  sources: string[];
}

function str(answers: Answers, key: string): string {
  const v = answers[key];
  return typeof v === "string" ? v : "";
}
function has(answers: Answers, key: string, value: string): boolean {
  const v = answers[key];
  return Array.isArray(v) && v.includes(value);
}

/** What the answers say the business holds, and the document kinds that would show it. */
export function claimsIn(answers: Answers): Claim[] {
  const claims: Claim[] = [
    { claimed: str(answers, "q5_1_gst_registered") === GST_YES, what: "GST registration", types: ["gst_registration"], sources: ["q5_1_gst_registered"] },
    { claimed: str(answers, "q5_2_udyam_registered") === UDYAM_YES, what: "Udyam registration", types: ["udyam_registration"], sources: ["q5_2_udyam_registered"] },
    { claimed: has(answers, "q3_6_environmental_certs", ENV_CERTS[3]), what: "ISO 14001", types: ["iso_14001"], sources: ["q3_6_environmental_certs"] },
    { claimed: has(answers, "q3_6_environmental_certs", ENV_CERTS[0]) || has(answers, "q3_6_environmental_certs", ENV_CERTS[2]), what: "GOTS or organic certification", types: ["material_certificate"], sources: ["q3_6_environmental_certs"] },
    { claimed: has(answers, "q3_6_environmental_certs", ENV_CERTS[1]), what: "OEKO-TEX certification", types: ["chemical_certificate"], sources: ["q3_6_environmental_certs"] },
    { claimed: has(answers, "q3_6_environmental_certs", ENV_CERTS[4]), what: "BIS certification", types: ["bis_certificate"], sources: ["q3_6_environmental_certs"] },
    { claimed: SOCIAL_CERTS.some((c) => has(answers, "q4_7_social_certs", c)), what: "a social certification", types: ["social_certificate"], sources: ["q4_7_social_certs"] },
    { claimed: str(answers, "q6_4_gi_tag_held") === GI_YES, what: "a GI tag", types: ["gi_certificate"], sources: ["q6_4_gi_tag_held"] },
    { claimed: str(answers, "q6_6_pehchaan_card") === PEHCHAAN_YES || str(answers, "q6_8_craftmark_cert") === CRAFTMARK_YES, what: "a Pehchaan card or Craftmark", types: ["artisan_id"], sources: ["q6_6_pehchaan_card", "q6_8_craftmark_cert"] },
    { claimed: str(answers, "q3_2f_carbon_footprint_done").startsWith("Yes: a third-party"), what: "a third-party carbon footprint", types: ["lca_verified", "carbon_consultant_report"], sources: ["q3_2f_carbon_footprint_done"] },
    { claimed: str(answers, "q3_6a_lca_done").startsWith("Yes: a full LCA"), what: "a full LCA", types: ["lca_verified", "carbon_consultant_report"], sources: ["q3_6a_lca_done"] },
    { claimed: str(answers, "q5_7_sourcing_practice").startsWith("Our ethics or sourcing practices are independently verified"), what: "an independent ethics or sourcing audit", types: ["independent_audit", "social_certificate"], sources: ["q5_7_sourcing_practice"] },
  ];
  return claims.filter((c) => c.claimed);
}

const seen = (row: RegisterRow) => row.status === "Seen and read";

function suggestionFor(id: IndicatorId, register: readonly RegisterRow[]): EvidenceSuggestion {
  const supporting = register.filter((r) => seen(r) && r.supports.includes(id));
  const a = supporting.filter((r) => r.grade === "A");
  const c = supporting.filter((r) => r.grade === "C");
  const toDecide = supporting.filter((r) => r.grade === "B");
  if (a.length > 0) return { evidence: "Third-Party Verified", rows: a, toDecide };
  if (c.length > 0) return { evidence: "Self-Reported", rows: c, toDecide };
  return { evidence: "None/Proxy", rows: [], toDecide };
}

/** E1 and E4 inputs come from the reports themselves: the AI step sets them and their evidence together. */
const SET_WITH_INPUT: readonly IndicatorId[] = ["E1", "E4"];

const RANK: Readonly<Record<Evidence, number>> = { "None/Proxy": 0, "Self-Reported": 1, "Third-Party Verified": 2 };

/** GOTS goods carry at least 70% organic fibre ("made with organic"); 95% to be labelled "organic". */
const GOTS_MIN_ORGANIC = 70;
const isGots = (row: RegisterRow) => /GOTS|Global Organic Textile/i.test(`${row.title ?? ""} ${row.issuer ?? ""} ${row.fileName}`);

export function applyDocuments(answers: Answers, proposals: AnswerProposals, examined: readonly RegisterRow[]): DocumentResult {
  const flags = [...proposals.flags];
  const register = [...examined];

  for (const claim of claimsIn(answers)) {
    if (register.some((r) => seen(r) && claim.types.includes(r.type))) continue;
    const type = claim.types[0] ?? "other";
    register.push({
      fileId: "", fileName: "", type, label: DOCUMENT_TYPES[type].label, title: null, issuer: null, holder: null, validUntil: null,
      grade: "D", status: "Claimed, not received", supports: DOCUMENT_TYPES[type].supports, numbers: [],
      issues: [`The answers claim ${claim.what}, but no such document was uploaded.`],
    });
    flags.push(`Claimed, not received: ${claim.what} (${claim.sources.join(", ")}). Counts for nothing until seen.`);
  }
  for (const row of register) {
    if (seen(row) && row.issues.length > 0) flags.push(`${row.fileName} (${row.label}, grade ${row.grade}): ${row.issues.join(" ")}`);
  }

  const evidence = Object.fromEntries(INDICATORS.map((id) => [id, suggestionFor(id, register)])) as Record<IndicatorId, EvidenceSuggestion>;
  const indicators: Partial<Record<IndicatorId, Proposal>> = {};
  for (const [key, proposal] of Object.entries(proposals.indicators) as [IndicatorId, Proposal][]) {
    const suggestion = evidence[key];
    const current = proposal.evidence ?? "None/Proxy";
    const raise = proposal.input !== null && !SET_WITH_INPUT.includes(key) && RANK[suggestion.evidence] > RANK[current];
    indicators[key] = raise
      ? { ...proposal, evidence: suggestion.evidence, reason: `${proposal.reason} Backed by ${suggestion.rows.map((r) => `${r.fileName} (grade ${r.grade})`).join(", ")}.` }
      : proposal;
    // A GOTS certificate proves GOTS goods are at least 70% organic fibre, not the supplier's own %.
    const onlyGots = raise && key === "E2" && suggestion.rows.every((r) => r.type === "material_certificate" && isGots(r));
    const claimed = proposal.input;
    if (onlyGots && typeof claimed === "number" && claimed > GOTS_MIN_ORGANIC) {
      indicators[key] = {
        ...proposal,
        input: GOTS_MIN_ORGANIC,
        evidence: suggestion.evidence,
        reason: `${proposal.reason} The GOTS certificate (${suggestion.rows.map((r) => r.fileName).join(", ")}) proves at least ${String(GOTS_MIN_ORGANIC)}% organic fibre, not ${String(claimed)}%: counted as ${String(GOTS_MIN_ORGANIC)}%.`,
      };
      flags.push(`E2: the supplier says ${String(claimed)}%, but a GOTS certificate only proves ${String(GOTS_MIN_ORGANIC)}%; counted as ${String(GOTS_MIN_ORGANIC)}%. A lab test or transaction certificate stating the % would count in full.`);
    }
    // "Non-toxic" was capped for want of a lab test: a grade A test or chemical certificate lifts the cap.
    const tests = suggestion.rows.filter((r) => r.grade === "A" && (r.type === "product_safety_test" || r.type === "chemical_certificate"));
    if (key === "E5" && proposal.input === "Mostly safe inputs" && CHEMICAL_LEVEL[str(answers, "q3_5_chemical_approach")] === "Non-toxic production" && tests.length > 0) {
      indicators[key] = {
        ...proposal,
        input: "Non-toxic production",
        evidence: suggestion.evidence,
        reason: `Says non-toxic. It lists chemicals that would need a lab test, and ${tests.map((r) => r.fileName).join(", ")} is one (grade A), so it counts as non-toxic. Open it and check it says Pass.`,
      };
    }
    for (const row of suggestion.toDecide) {
      flags.push(`${key}: ${row.fileName} (grade B) could support it. Decide: Third-Party Verified, Self-Reported or None/Proxy.`);
    }
  }

  // G1: registrations count only when checked against the certificate.
  const verified = (type: DocumentTypeId) => register.some((r) => seen(r) && r.type === type && r.grade === "A");
  const g1 = proposals.checklists.G1.map((part): ChecklistPart => {
    if (part.points === 0) return part;
    if (part.label === "GST registered and valid" && !verified("gst_registration")) return { ...part, points: 0, note: "GST answered yes, but no grade A GST certificate was seen." };
    if (part.label === "Udyam registered and valid" && !verified("udyam_registration")) return { ...part, points: 0, note: "Udyam answered yes, but no grade A Udyam certificate was seen." };
    return part;
  });
  const g1Proposal = indicators.G1;
  if (g1Proposal) indicators.G1 = { ...g1Proposal, input: g1.reduce((s, p) => s + p.points, 0) };

  // G2: an audit claimed but not seen scores what the policy supports.
  const g2 = indicators.G2;
  if (g2?.input === "Auditable governance system" && !verified("independent_audit") && !verified("social_certificate")) {
    const policy = register.some((r) => seen(r) && r.type === "ethics_policy");
    if (policy) {
      indicators.G2 = { ...g2, input: "Documented ethics process", evidence: "None/Proxy", reason: "Claims independent verification, but no audit was seen; scored at what the ethics policy supports." };
    }
    flags.push(`G2: claims independently verified ethics, but no audit report was seen${policy ? "; scored as Documented ethics process" : ""}. Ask which audit supports it.`);
  }

  return {
    register,
    proposals: { ...proposals, indicators, checklists: { ...proposals.checklists, G1: g1 }, flags },
    evidence,
  };
}
