import { SECTIONS, type Answers } from "@/lib/assessment/questions";
import type { DocumentResult } from "./apply-documents";
import { DOCUMENT_TYPES, type DocumentTypeId } from "./document-types";
import type { Condition } from "./framework";
import type { AnswerProposals, Proposal } from "./from-answers";
import type { RegisterRow } from "./register";

/** A question's number in the form ("q7_1_track_energy" → "3.7"). */
const REFS = new Map(SECTIONS.flatMap((s) => s.questions.map((q) => [q.key, q.ref] as const)));
const refOf = (key: string) => REFS.get(key) ?? key;

/**
 * Readiness (R1–R4): how well the business manages what it does, read from
 * the answers with the manual's guidance, and certifications counted from
 * the documents. "Systematic and verified" always needs an independent
 * certificate or audit seen at grade A; an answer alone reaches "Regular
 * and documented" at most.
 */

type Level = Condition<"R1">;
const LEVELS: readonly Level[] = ["No system / no tracking", "Informal / ad hoc", "Regular and documented", "Systematic and verified"];
const higher = (a: Level, b: Level): Level => (LEVELS.indexOf(a) >= LEVELS.indexOf(b) ? a : b);

// Tests check every option of these questions is mapped.
export const ENERGY_LEVEL: Readonly<Record<string, Level>> = {
  "No: we do not track this currently": "No system / no tracking",
  "We have informal records, for example we keep our electricity bills": "Informal / ad hoc",
  "Yes: we record our monthly energy use in a spreadsheet or logbook": "Regular and documented",
  "Yes: we have a formal energy management system and track renewable vs non-renewable energy": "Systematic and verified",
};
export const CHANGES_LEVEL: Readonly<Record<string, Level>> = {
  "No specific changes yet": "No system / no tracking",
  "Yes: small changes to reduce waste or energy": "Informal / ad hoc",
  "Yes: significant changes in our process, materials, or energy source": "Regular and documented",
  "Yes: our entire business was designed from the beginning to minimise environmental impact": "Regular and documented",
};
export const TERMS_LEVEL: Readonly<Record<string, Level>> = {
  "Nothing written: we work on trust and verbal agreement": "No system / no tracking",
  "Some things are written: letters, contracts or a few policies": "Informal / ad hoc",
  "Yes: written contracts or HR policies that everyone gets when they join": "Regular and documented",
  "Yes: written, and independently verified": "Systematic and verified",
};
export const SAFETY_MANAGEMENT: Readonly<Record<string, Level>> = {
  "We do not have any specific health or safety measures in place": "No system / no tracking",
  "We have some basic informal safety measures, for example protective equipment is available": "Informal / ad hoc",
  "We have documented safety practices that workers follow regularly": "Regular and documented",
  "We have a strong safety system: documented, workers are trained, and we review it regularly": "Regular and documented",
};
export const SOURCING_MANAGEMENT: Readonly<Record<string, Level>> = {
  "We haven't thought about this formally yet": "No system / no tracking",
  "We prefer good suppliers, but nothing is written": "Informal / ad hoc",
  "We have written criteria or an ethics or sourcing policy": "Regular and documented",
  "We have a supplier code of conduct and check our suppliers against it": "Regular and documented",
  "Our ethics or sourcing practices are independently verified": "Systematic and verified",
};

/** Certificates that show a management system is independently verified, per indicator. */
const VERIFIES: Readonly<Record<"R1" | "R2" | "R3", readonly DocumentTypeId[]>> = {
  R1: ["iso_14001"],
  R2: ["iso_45001", "social_certificate", "independent_audit"],
  R3: ["independent_audit", "social_certificate"],
};

const str = (answers: Answers, key: string): string => {
  const v = answers[key];
  return typeof v === "string" ? v.trim() : "";
};

const verifiedBy = (register: readonly RegisterRow[], types: readonly DocumentTypeId[]) =>
  register.filter((r) => r.status === "Seen and read" && r.grade === "A" && types.includes(r.type));

interface Part {
  key: string;
  level: Level | undefined;
}

function management(id: "R1" | "R2" | "R3", parts: readonly Part[], docs: DocumentResult, flags: string[]): Proposal {
  const answered = parts.filter((p): p is Part & { level: Level } => p.level !== undefined);
  const sources = parts.map((p) => p.key);
  if (answered.length === 0) return { input: null, evidence: null, sources, reason: "Not answered." };

  let level = answered.map((p) => p.level).reduce(higher);
  const proof = verifiedBy(docs.register, VERIFIES[id]);
  let reason =
    answered.length === 1
      ? `From answer ${refOf(answered[0]?.key ?? "")}: ${level}.`
      : `The higher of the answers: ${answered.map((p) => `${refOf(p.key)} says ${p.level}`).join("; ")}.`;
  if (proof.length > 0) {
    level = "Systematic and verified";
    reason = `Verified by ${proof.map((r) => `${r.fileName} (${r.label}, grade A)`).join(", ")}.`;
  } else if (level === "Systematic and verified") {
    level = "Regular and documented";
    reason += " No independent certificate or audit seen, so Regular and documented.";
    flags.push(`${id}: the answers describe a verified system, but no certificate or audit was seen; scored Regular and documented.`);
  }
  const suggestion = docs.evidence[id];
  return { input: level, evidence: suggestion.evidence, sources, reason: suggestion.rows.length > 0 ? `${reason} Evidence: ${suggestion.rows.map((r) => `${r.fileName} (grade ${r.grade})`).join(", ")}.` : reason };
}

/**
 * R4 counts only registrations and certificates seen, in date and in this
 * business's name (grade A). Our reading of the levels, to confirm with
 * Varna: none → No certifications; registrations or one certificate →
 * 1–2 basic registrations; two or more certificates → Multiple verified;
 * four or more → Comprehensive.
 */
export function certificationLevel(register: readonly RegisterRow[]): { level: Condition<"R4">; registrations: string[]; certificates: string[] } {
  const counted = register.filter((r) => r.status === "Seen and read" && r.grade === "A" && r.supports.includes("R4"));
  const kinds = (cls: string) => [...new Set(counted.filter((r) => DOCUMENT_TYPES[r.type].gradeClass === cls).map((r) => r.label))];
  const registrations = kinds("government");
  const certificates = kinds("accredited");
  const level: Condition<"R4"> =
    certificates.length >= 4 ? "Comprehensive certification portfolio"
    : certificates.length >= 2 ? "Multiple verified certifications"
    : certificates.length + registrations.length > 0 ? "1–2 basic registrations"
    : "No certifications";
  return { level, registrations, certificates };
}

/** Adds R1–R4 to the proposals once the documents are graded. */
export function proposeReadiness(answers: Answers, docs: DocumentResult): AnswerProposals {
  const flags = [...docs.proposals.flags];
  const level = (map: Readonly<Record<string, Level>>, key: string): Part => ({ key, level: map[str(answers, key)] });

  const R1 = management("R1", [level(ENERGY_LEVEL, "q7_1_track_energy"), level(CHANGES_LEVEL, "q7_2_environmental_changes")], docs, flags);
  const R2 = management("R2", [level(TERMS_LEVEL, "q4_5_worker_terms"), level(SAFETY_MANAGEMENT, "q4_6_health_safety")], docs, flags);
  const R3 = management("R3", [level(SOURCING_MANAGEMENT, "q5_7_sourcing_practice")], docs, flags);

  const certs = certificationLevel(docs.register);
  const counted = [...certs.registrations, ...certs.certificates];
  const R4: Proposal = {
    input: certs.level,
    evidence: counted.length > 0 ? "Third-Party Verified" : "None/Proxy",
    sources: ["q3_6_environmental_certs", "q4_7_social_certs", "documents"],
    reason: counted.length > 0 ? `Seen, in date and in its name: ${counted.join(", ")}.` : "No registration or certificate seen at grade A.",
  };

  return { ...docs.proposals, indicators: { ...docs.proposals.indicators, R1, R2, R3, R4 }, flags };
}
