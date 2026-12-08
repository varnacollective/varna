import type { ExaminedDocument, NumberKind } from "@/agents/documents/examine-document";
import { validGstin, validUdyam } from "@/agents/documents/read-document";
import type { IndicatorId } from "./calculate";
import { parseDate } from "./dates";
import { DOCUMENT_TYPES, type DocumentTypeId } from "./document-types";

/**
 * The document register: one row per document, graded by code from what the
 * AI quoted. Grades follow the manual:
 * - A: issued by a government body, or an accredited certification body or
 *   lab (accreditation shown), seen, in date and in this business's name.
 * - B: third party but limited: not accredited, a consultant, expired, or
 *   issued to someone else. Its evidence weight is a person's decision.
 * - C: made by the business itself.
 * - D: claimed or listed but not seen, or unreadable. Counts for nothing.
 * Every reason a document lost its grade, or looks wrong, is an issue.
 */

export type Grade = "A" | "B" | "C" | "D";
export type DocumentStatus = "Seen and read" | "Claimed, not received" | "Unreadable";

export interface RegisterRow {
  /** The uploaded file (empty for a claim with no file). */
  fileId: string;
  fileName: string;
  type: DocumentTypeId;
  label: string;
  title: string | null;
  issuer: string | null;
  holder: string | null;
  validUntil: string | null;
  grade: Grade;
  status: DocumentStatus;
  supports: readonly IndicatorId[];
  /** Registration numbers printed on it. */
  numbers: { kind: NumberKind; value: string }[];
  /** Why the grade dropped, or what looks wrong. Plain sentences for the reviewer. */
  issues: string[];
}

/** What the business said about itself, to check documents against. */
export interface EnterpriseFacts {
  legalName: string;
  brandName: string;
  gstin: string;
  udyam: string;
}

export interface ExaminedFile {
  fileId: string;
  fileName: string;
  /** null = the file couldn't be read. */
  documents: readonly ExaminedDocument[] | null;
}

// ---- names ------------------------------------------------------------------

const NOISE = new Set([
  "m", "s", "ms", "the", "pvt", "private", "ltd", "limited", "llp", "opc", "co", "company", "india", "and", "of", "inc", "corp",
]);

function nameWords(name: string): string[] {
  return name
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .split(" ")
    .filter((w) => w !== "" && !NOISE.has(w));
}

/**
 * Whether a printed holder names this business: after dropping "Pvt Ltd",
 * "M/s" and the like, every word of the shorter name is in the longer one.
 */
export function namesMatch(holder: string, ...names: readonly string[]): boolean {
  const h = nameWords(holder);
  if (h.length === 0) return false;
  return names.some((name) => {
    const n = nameWords(name);
    if (n.length === 0) return false;
    const [short, long] = h.length <= n.length ? [h, new Set(n)] : [n, new Set(h)];
    return short.every((w) => long.has(w));
  });
}

// ---- grading ----------------------------------------------------------------

const NOT_ACCREDITED = /\b(non|not)[\s-]*(nabl|accredit)/i;

function baseGrade(doc: ExaminedDocument, issues: string[]): Grade {
  const type = DOCUMENT_TYPES[doc.type];
  if (doc.issuer_kind === "the_business") return "C";
  switch (type.gradeClass) {
    case "own":
      return "C";
    case "limited":
      return "B";
    case "government":
      if (doc.issuer_kind === "government") return "A";
      issues.push("Not shown as issued by a government body.");
      return "B";
    case "accredited": {
      const independent = doc.issuer_kind === "certification_body" || doc.issuer_kind === "laboratory";
      const accredited = doc.accreditation !== null && !NOT_ACCREDITED.test(doc.accreditation.value);
      if (independent && accredited) return "A";
      if (!independent) issues.push("Not issued by an independent certification body or lab.");
      else if (doc.accreditation && NOT_ACCREDITED.test(doc.accreditation.value)) issues.push(`Marked "${doc.accreditation.value}".`);
      else issues.push("No accreditation shown for the issuer.");
      return "B";
    }
  }
}

const DAY = 86_400_000;

const lower = (grade: Grade, to: Grade): Grade => (grade < to ? to : grade);

/** Grades one examined document against the business's own facts. */
export function gradeDocument(doc: ExaminedDocument, facts: EnterpriseFacts, now: Date): { grade: Grade; issues: string[] } {
  const issues: string[] = [];
  let grade = baseGrade(doc, issues);
  const type = DOCUMENT_TYPES[doc.type];

  // Holder: this business, someone else, or no name at all.
  if (doc.holder === null) {
    if (grade === "A") {
      issues.push("No business name printed on it.");
      grade = "B";
    }
  } else if (facts.legalName || facts.brandName) {
    if (!namesMatch(doc.holder.value, facts.legalName, facts.brandName)) {
      issues.push(`Issued to "${doc.holder.value}", not this business. Check who holds it (contract manufacturer, partner, state body?).`);
      if (grade === "A") grade = "B";
    }
  }

  // Dates: expired, unclear, or impossible.
  const issued = doc.issued_on ? parseDate(doc.issued_on.value) : null;
  const until = doc.valid_until ? parseDate(doc.valid_until.value) : null;
  if (doc.issued_on && !issued) issues.push(`Issue date "${doc.issued_on.value}" is unclear.`);
  if (doc.valid_until && !until) issues.push(`Expiry date "${doc.valid_until.value}" is unclear.`);
  // A document is valid through its expiry day.
  if (until && until.getTime() + DAY < now.getTime()) {
    issues.push(`Expired on ${doc.valid_until?.value ?? ""}.`);
    grade = lower(grade, "B");
  }
  if (!doc.valid_until && type.expires) issues.push("No expiry date shown.");
  if (issued && issued.getTime() > now.getTime()) issues.push(`Issue date ${doc.issued_on?.value ?? ""} is in the future: check the document is genuine.`);
  if (issued && until && until.getTime() < issued.getTime()) issues.push("Expires before it was issued: check the document is genuine.");

  // Numbers: valid, and the same as the answers.
  for (const n of doc.numbers) {
    if (n.kind === "gstin") {
      const gstin = validGstin(n.value);
      const answered = validGstin(facts.gstin);
      if (gstin && answered && gstin !== answered) issues.push(`GSTIN ${gstin} differs from the answer (${answered}). The document counts; ask about the answer.`);
    }
    if (n.kind === "udyam") {
      const udyam = validUdyam(n.value);
      const answered = validUdyam(facts.udyam);
      if (!udyam) issues.push(`"${n.value}" isn't in the Udyam number format: check the document is genuine.`);
      else if (answered && udyam !== answered) issues.push(`Udyam ${udyam} differs from the answer (${answered}).`);
    }
    if (n.kind === "cin" && !/^[LU]\d{5}[A-Z]{2}\d{4}[A-Z]{3}\d{6}$/.test(n.value.replace(/\s+/g, "").toUpperCase())) {
      issues.push(`"${n.value}" isn't in the CIN format: check the document is genuine.`);
    }
  }

  return { grade, issues };
}

/**
 * A lab's test report is a test, not a certificate, even when it names a
 * certificate's standard (e.g. "tested to OEKO-TEX Standard 100"): it has
 * no expiry and isn't on any certificate list.
 */
export function asTestReport(doc: ExaminedDocument): ExaminedDocument {
  const report = doc.issuer_kind === "laboratory" && /\b(test|analysis)\s+report\b|\breport of analysis\b/i.test(doc.title.value);
  return report && doc.type === "chemical_certificate" ? { ...doc, type: "product_safety_test" } : doc;
}

/** "Not Applicable", "N/A", "-" in the validity field mean it doesn't expire (e.g. a GST registration). */
const NO_EXPIRY = /^\s*(not\s+applicable|n\.?\s*\/?\s*a\.?|nil|none|-+)\s*$/i;
export function withoutNoExpiry(doc: ExaminedDocument): ExaminedDocument {
  return doc.valid_until && NO_EXPIRY.test(doc.valid_until.value) ? { ...doc, valid_until: null } : doc;
}

/** The register rows for the examined files: one per document found, one per unreadable file. */
export function registerRows(files: readonly ExaminedFile[], facts: EnterpriseFacts, now: Date): RegisterRow[] {
  return files.flatMap((file): RegisterRow[] => {
    if (file.documents === null) {
      return [{
        fileId: file.fileId, fileName: file.fileName, type: "other", label: DOCUMENT_TYPES.other.label, title: null, issuer: null, holder: null,
        validUntil: null, grade: "D", status: "Unreadable", supports: [], numbers: [], issues: ["Couldn't be read: counts for nothing until a person opens it."],
      }];
    }
    if (file.documents.length === 0) {
      return [{
        fileId: file.fileId, fileName: file.fileName, type: "other", label: DOCUMENT_TYPES.other.label, title: null, issuer: null, holder: null,
        validUntil: null, grade: "D", status: "Seen and read", supports: [], numbers: [], issues: ["No document found in this file."],
      }];
    }
    return file.documents.map((read) => {
      const doc = withoutNoExpiry(asTestReport(read));
      const { grade, issues } = gradeDocument(doc, facts, now);
      return {
        fileId: file.fileId,
        fileName: file.fileName,
        type: doc.type,
        label: DOCUMENT_TYPES[doc.type].label,
        title: doc.title.value,
        issuer: doc.issuer?.value ?? null,
        holder: doc.holder?.value ?? null,
        validUntil: doc.valid_until?.value ?? null,
        grade,
        status: "Seen and read",
        supports: DOCUMENT_TYPES[doc.type].supports,
        numbers: doc.numbers.map((n) => ({ kind: n.kind, value: n.value })),
        issues,
      };
    });
  });
}
