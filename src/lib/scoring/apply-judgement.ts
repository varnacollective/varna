import type { JudgeAnswer, Quote, Source } from "@/agents/scoring/judge-indicators";
import type { Answers } from "@/lib/assessment/questions";
import type { DocumentResult, EvidenceSuggestion } from "./apply-documents";
import type { IndicatorId } from "./calculate";
import type { DocumentTypeId } from "./document-types";
import type { Evidence } from "./framework";
import type { AnswerProposals, ChecklistPart, Proposal } from "./from-answers";
import type { RegisterRow } from "./register";
import { round } from "./round";

/**
 * The AI's judgements, held to what the evidence supports (all code):
 * - E1: the % reduction (stated, or worked out from both footprints).
 *   Third-Party Verified only from a verified LCA seen at grade A;
 *   otherwise Self-Reported.
 * - E3: "compostable" needs a compostability test seen; without one it is
 *   scored Recyclable only, as the manual says.
 * - C1: "Authentic heritage craft preservation" needs a tradition of 100
 *   years or more in the answers. C2: "GI-tagged" needs the GI certificate
 *   seen in the business's name. C1–C3 only for craft-led businesses.
 * - G1 product certification and G3 illegal sources: checklist points.
 * Every proposal keeps the quotes, so a reviewer sees what it rests on.
 */

const seen = (register: readonly RegisterRow[], types: readonly DocumentTypeId[], grades: readonly string[] = ["A"]) =>
  register.filter((r) => r.status === "Seen and read" && types.includes(r.type) && grades.includes(r.grade));

const cite = (quotes: readonly Quote[]) => quotes.map((q) => `"${q.quote}" (${q.source})`).join("; ");
const sourceIds = (quotes: readonly Quote[]) => [...new Set(quotes.map((q) => q.source))];

const evidenceFrom = (suggestion: EvidenceSuggestion): Evidence => suggestion.evidence;

const OLD_TRADITION = ["100 to 500 years", "More than 500 years"];

export function applyJudgement(answers: Answers, docs: DocumentResult, proposals: AnswerProposals, judged: JudgeAnswer, sources: readonly Source[]): AnswerProposals {
  const flags = [...proposals.flags];
  const indicators: Partial<Record<IndicatorId, Proposal>> = { ...proposals.indicators };
  const register = docs.register;
  const byId = new Map(sources.map((s) => [s.id, s]));

  // E1: carbon reduction vs conventional.
  const e1 = judged.E1;
  if (e1) {
    const pct = e1.reduction_pct ?? (e1.product_co2 !== null && e1.conventional_co2 !== null ? round(((e1.conventional_co2 - e1.product_co2) / e1.conventional_co2) * 100, 1) : null);
    if (pct !== null) {
      const files = e1.quotes.map((q) => byId.get(q.source)?.document).filter((d) => d !== undefined);
      const verified = files.some((d) => d.type === "lca_verified" && seen(register, ["lca_verified"]).some((r) => r.fileName === d.fileName));
      indicators.E1 = {
        input: pct,
        evidence: verified ? "Third-Party Verified" : "Self-Reported",
        sources: sourceIds(e1.quotes),
        reason: `${e1.reason} ${e1.reduction_pct === null ? `Worked out: (${String(e1.conventional_co2)} − ${String(e1.product_co2)}) ÷ ${String(e1.conventional_co2)}.` : ""} From ${cite(e1.quotes)}.${verified ? "" : " Not from a verified LCA seen at grade A, so Self-Reported."}`.replace(/\s+/g, " ").trim(),
      };
    }
  }

  // E3: end of life.
  const e3 = judged.E3;
  if (e3) {
    let condition = e3.condition;
    let note = "";
    if (condition === "Compostable / Upcyclable" && e3.claim === "compostable") {
      const tests = seen(register, ["compostability_test"], ["A", "B"]);
      if (tests.length === 0) {
        condition = "Recyclable only";
        note = " Compostable claimed, but no compostability test (IS/ISO 17088, EN 13432, ASTM D6400 or AS 5810) was seen: scored Recyclable only.";
        flags.push("E3: compostable claimed without a compostability test; scored Recyclable only. Raise it if a test is found.");
      } else if (tests.every((t) => t.grade === "B")) {
        flags.push(`E3: the compostability test (${tests.map((t) => t.fileName).join(", ")}) is grade B; decide whether it supports the claim.`);
      }
    }
    indicators.E3 = { input: condition, evidence: evidenceFrom(docs.evidence.E3), sources: sourceIds(e3.quotes), reason: `${e3.reason} From ${cite(e3.quotes)}.${note}` };
  } else {
    indicators.E3 = { input: null, evidence: null, sources: ["q2_products"], reason: "Nothing says what happens to the main product after use." };
  }

  // C1–C3: craft-led only.
  if (proposals.craftLed) {
    const c1 = judged.C1;
    if (c1) {
      let condition = c1.condition;
      let note = "";
      const age = typeof answers.q6_2_craft_tradition_age === "string" ? answers.q6_2_craft_tradition_age : "";
      if (condition === "Authentic heritage craft preservation" && !OLD_TRADITION.includes(age)) {
        condition = "Artisan-led production";
        note = ` Heritage preservation needs a tradition of 100 years or more; the answer is "${age || "not given"}".`;
        flags.push("C1: heritage craft judged, but the tradition isn't shown as 100+ years old; scored Artisan-led production.");
      }
      indicators.C1 = { input: condition, evidence: evidenceFrom(docs.evidence.C1), sources: sourceIds(c1.quotes), reason: `${c1.reason} From ${cite(c1.quotes)}.${note}` };
    }
    const c2 = judged.C2;
    if (c2) {
      let condition = c2.condition;
      let note = "";
      if (condition === "GI-tagged / heritage preservation") {
        const gi = seen(register, ["gi_certificate"]);
        if (gi.length === 0) {
          condition = "Regional significance";
          note = " A GI tag counts only with the certificate seen, showing the business or its artisans as owner or authorised user.";
          flags.push("C2: GI tag not shown by a certificate in the business's name; scored Regional significance. Check the GI registry if an authorised-user number is given.");
        }
      }
      indicators.C2 = { input: condition, evidence: evidenceFrom(docs.evidence.C2), sources: sourceIds(c2.quotes), reason: `${c2.reason} From ${cite(c2.quotes)}.${note}` };
    }
    const c3 = judged.C3;
    if (c3) {
      indicators.C3 = { input: c3.condition, evidence: evidenceFrom(docs.evidence.C3), sources: sourceIds(c3.quotes), reason: `${c3.reason} From ${cite(c3.quotes)}.` };
      if (c3.condition !== "No connection") flags.push("C3: the district's climate risk is taken from the answers; check it against the NDMA zone.");
    }
    for (const id of ["C1", "C2", "C3"] as const) {
      if (indicators[id]) continue;
      indicators[id] = { input: null, evidence: null, sources: ["q6_1_craft_forms", "q6_14_craft_story"], reason: "The craft answers don't say enough to judge this." };
      flags.push(`${id}: the AI couldn't judge this from the craft answers, so it counts as 0; read section 6 and set it.`);
    }
  }

  // G1: product certification where the category needs one.
  const needs = judged.product_certification;
  const certTypes: Readonly<Record<string, readonly DocumentTypeId[]>> = { food_safety: ["fssai", "product_safety_test"], bis: ["bis_certificate"] };
  const g1 = proposals.checklists.G1.map((part): ChecklistPart => {
    if (part.label !== "Product certification where needed") return part;
    if (needs.needs === "none") return { ...part, points: part.max, note: `None needed: ${needs.reason}` };
    const held = seen(register, certTypes[needs.needs] ?? []);
    if (held.length > 0) return { ...part, points: part.max, note: `Needed (${needs.needs}); held: ${held.map((r) => r.fileName).join(", ")}.` };
    flags.push(`G1: the product needs a certification (${needs.needs}): ${needs.reason} None was seen.`);
    return { ...part, points: 0, note: `Needed (${needs.needs}), but no certificate was seen.` };
  });
  const g1Proposal = indicators.G1;
  if (g1Proposal) indicators.G1 = { ...g1Proposal, input: g1.reduce((s, p) => s + p.points, 0), reason: g1Proposal.reason.replace(" (product certification decided later)", "") };

  // G3: no illegal sources (only with the suppliers named).
  const illegal = judged.illegal_sources;
  const g3 = proposals.checklists.G3.map((part): ChecklistPart => {
    if (part.label !== "No illegal sources") return part;
    const named = proposals.checklists.G3.find((p) => p.label === "Named suppliers")?.points ?? 0;
    if (illegal.concern) {
      flags.push(`G3: possible illegal source: ${illegal.reason} (${cite(illegal.quotes)}). A person must look at this.`);
      return { ...part, points: 0, note: `Concern: ${illegal.reason}` };
    }
    return named > 0 ? { ...part, points: part.max, note: `No sign of illegal sources: ${illegal.reason}` } : { ...part, points: 0, note: "Suppliers not named, so their sources can't be judged." };
  });
  const g3Proposal = indicators.G3;
  if (g3Proposal) indicators.G3 = { ...g3Proposal, input: g3.reduce((s, p) => s + p.points, 0), reason: g3Proposal.reason.replace(" (illegal sources decided later)", "") };

  return { ...proposals, indicators, checklists: { G1: g1, G3: g3 }, flags };
}
