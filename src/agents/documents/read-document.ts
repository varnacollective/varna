/**
 * Reading one supplier document to fill in answers: the AI task, the checks
 * on its answer, and the answers it gives.
 *
 * AI reads, code checks: every value must appear in the words it quotes from
 * the document, and identifiers must be valid (GSTIN checksum, Udyam format,
 * a real state, a plausible year). An answer that fails goes back to the AI
 * (the executor retries); after that the document is reported as not read,
 * never half-used. Code, not the AI, decides which question a value answers.
 */
import { z } from "zod/v4";
import type { AiTask } from "../list/ai/task";
import type { InputFile } from "../list/ai/provider";
import type { Proposal } from "@/lib/assessment/autofill";
import { CERTIFICATES_INSTRUCTIONS, GST_INSTRUCTIONS, READ_DOCUMENT_PROMPT_VERSION, UDYAM_INSTRUCTIONS } from "./prompts";
import {
  CRAFTMARK_YES,
  ENV_CERTS,
  GI_YES,
  GST_YES,
  INDIAN_STATES,
  PEHCHAAN_YES,
  SOCIAL_CERTS,
  UDYAM_YES,
} from "@/lib/assessment/questions";

export type ReadKind = "gst" | "udyam" | "certificates";

const Fact = z.strictObject({ value: z.string().min(1).max(300), quote: z.string().min(1).max(600) });
type Fact = z.infer<typeof Fact>;
/** A missing value: null, or `{"value": null}` as weaker models sometimes write it (same meaning, no retry). */
const MaybeFact = z.preprocess(
  (v) => (typeof v === "object" && v !== null && "value" in v && (v.value === null || v.value === "") ? null : v),
  Fact.nullable(),
);

export const GstAnswer = z.strictObject({
  is_gst_certificate: z.boolean(),
  legal_name: MaybeFact,
  trade_name: MaybeFact,
  gstin: MaybeFact,
  district: MaybeFact,
  state: MaybeFact,
});

export const UdyamAnswer = z.strictObject({
  is_udyam_certificate: z.boolean(),
  enterprise_name: MaybeFact,
  udyam_number: MaybeFact,
  date_of_incorporation: MaybeFact,
  district: MaybeFact,
  state: MaybeFact,
});

export const CERTIFICATE_KINDS = [
  "gots", "oeko_tex", "organic", "iso_14001", "bis", "fair_trade", "sa8000", "wfto", "gi_tag", "pehchaan", "craftmark", "esi", "fssai", "other",
] as const;
type CertificateKind = (typeof CERTIFICATE_KINDS)[number];

export const CertificatesAnswer = z.strictObject({
  certificates: z
    .array(
      z.strictObject({
        kind: z.enum(CERTIFICATE_KINDS),
        name: Fact,
        gi_tag_name: MaybeFact,
        pehchaan_number: MaybeFact,
      }),
    )
    .max(30),
});

export type GstAnswer = z.infer<typeof GstAnswer>;
export type UdyamAnswer = z.infer<typeof UdyamAnswer>;
export type CertificatesAnswer = z.infer<typeof CertificatesAnswer>;
export type ReadAnswer = GstAnswer | UdyamAnswer | CertificatesAnswer;

// ---- code checks -------------------------------------------------------------------

/** Lower case, letters and digits only, single spaces: for "does the value appear in the quote". */
function plain(text: string): string {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

export function appearsIn(value: string, quote: string): boolean {
  const v = plain(value);
  return v !== "" && ` ${plain(quote)} `.includes(` ${v} `);
}

const GSTIN_CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/** The GSTIN with spaces removed and in capitals, if its format and check character are right. */
export function validGstin(raw: string): string | null {
  const gstin = raw.replace(/\s+/g, "").toUpperCase();
  if (!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin)) return null;
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const product = GSTIN_CHARS.indexOf(gstin.charAt(i)) * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(product / 36) + (product % 36);
  }
  return GSTIN_CHARS.charAt((36 - (sum % 36)) % 36) === gstin.charAt(14) ? gstin : null;
}

/** The Udyam number in its standard form, if its format is right. */
export function validUdyam(raw: string): string | null {
  const udyam = raw.replace(/\s+/g, "").toUpperCase();
  return /^UDYAM-[A-Z]{2}-\d{2}-\d{7}$/.test(udyam) ? udyam : null;
}

const STATE_ALIASES: Record<string, string> = {
  delhi: "Delhi (NCT)",
  "nct of delhi": "Delhi (NCT)",
  "new delhi": "Delhi (NCT)",
  orissa: "Odisha",
  pondicherry: "Puducherry",
  "jammu kashmir": "Jammu and Kashmir",
  "andaman nicobar islands": "Andaman and Nicobar Islands",
};

/** The state as it appears in the form's list, if it is one. */
export function stateOf(raw: string): string | null {
  const p = plain(raw).replace(/\band\b/g, " ").replace(/\s+/g, " ").trim();
  const match = INDIAN_STATES.find((s) => plain(s).replace(/\band\b/g, " ").replace(/\s+/g, " ").trim() === p);
  return match ?? STATE_ALIASES[p] ?? null;
}

/** The year in a date as written ("01/07/2017", "2017-07-01", "1st July 2017"), if plausible. */
export function yearOf(raw: string, now: Date): string | null {
  const years = raw.match(/\b(1[89]\d{2}|20\d{2})\b/g) ?? [];
  const year = years.length === 1 ? Number(years[0]) : NaN;
  return year >= 1800 && year <= now.getFullYear() ? String(year) : null;
}

/** Words a certificate of each kind must show, so the AI can't file one kind as another. */
const KIND_WORDS: Partial<Record<CertificateKind, RegExp>> = {
  gots: /\bgots\b|global organic textile/i,
  oeko_tex: /oeko[\s-]?tex/i,
  organic: /organic/i,
  iso_14001: /14001/,
  bis: /\bbis\b|bureau of indian standards|\bisi\b/i,
  fair_trade: /fair\s?trade/i,
  sa8000: /sa\s?8000/i,
  wfto: /\bwfto\b|world fair trade/i,
  gi_tag: /geographical indication|\bg\.?\s?i\.?\b/i,
  pehchaan: /pehchaan|pehchan|artisan (identity|id)/i,
  craftmark: /craft\s?mark/i,
};

/** A name ending in "and", "of", "&"… was cut off at a line end. */
export function cutOff(name: string): boolean {
  return /(?:\b(?:and|of|the|for|&)|[&,(-])$/i.test(name.trim());
}

/** A district from a GST address only when the document labels it ("District- Nadia"). */
export function labelledDistrict(fact: Fact): boolean {
  return ` ${plain(fact.quote)} `.includes(` district ${plain(fact.value)} `);
}

function factProblems(name: string, fact: Fact | null): string[] {
  if (!fact) return [];
  return appearsIn(fact.value, fact.quote) ? [] : [`"${name}": the value "${fact.value}" isn't in its quote. Quote the exact words on the document that contain it.`];
}

export function checkAnswer(kind: ReadKind, answer: ReadAnswer, now: Date): string[] {
  const problems: string[] = [];
  if (kind === "certificates") {
    const a = answer as CertificatesAnswer;
    a.certificates.forEach((c, i) => {
      problems.push(...factProblems(`certificates[${String(i)}].name`, c.name));
      problems.push(...factProblems(`certificates[${String(i)}].gi_tag_name`, c.gi_tag_name));
      problems.push(...factProblems(`certificates[${String(i)}].pehchaan_number`, c.pehchaan_number));
      const words = KIND_WORDS[c.kind];
      if (words && !words.test(c.name.quote)) problems.push(`certificates[${String(i)}]: the quote doesn't show a ${c.kind} certificate. Use the kind the document shows, or "other".`);
    });
    return problems;
  }
  const facts: Record<string, Fact | null> = Object.fromEntries(Object.entries(answer).filter(([k]) => !k.startsWith("is_")));
  for (const [name, fact] of Object.entries(facts)) problems.push(...factProblems(name, fact));
  const gst = kind === "gst" ? (answer as GstAnswer) : null;
  const udyam = kind === "udyam" ? (answer as UdyamAnswer) : null;
  for (const name of [gst?.legal_name, gst?.trade_name, udyam?.enterprise_name]) {
    if (name && cutOff(name.value)) problems.push(`The name "${name.value}" stops mid-way: it continues on the next line. Give the whole name and quote all its lines.`);
  }
  if (gst?.gstin && validGstin(gst.gstin.value) === null) problems.push(`"gstin": "${gst.gstin.value}" isn't a valid GSTIN (15 characters, with a matching check character). Copy it again exactly, or use null.`);
  if (udyam?.udyam_number && validUdyam(udyam.udyam_number.value) === null) problems.push(`"udyam_number": "${udyam.udyam_number.value}" isn't in the form UDYAM-XX-00-0000000. Copy it again exactly, or use null.`);
  const date = udyam?.date_of_incorporation ?? null;
  if (date && yearOf(date.value, now) === null) problems.push(`The date "${date.value}" has no clear year. Copy it exactly, or use null.`);
  const state = gst?.state ?? udyam?.state ?? null;
  if (state && stateOf(state.value) === null) problems.push(`"state": "${state.value}" isn't an Indian state or union territory. Copy the state name from the address, or use null.`);
  return problems;
}

// ---- the task ---------------------------------------------------------------------

export interface ReadRequest {
  kind: ReadKind;
  file: InputFile;
  now: Date;
}

export function readDocumentTask(request: ReadRequest): AiTask<ReadAnswer> {
  const { kind, file, now } = request;
  const instructions = kind === "gst" ? GST_INSTRUCTIONS : kind === "udyam" ? UDYAM_INSTRUCTIONS : CERTIFICATES_INSTRUCTIONS;
  const schema: z.ZodType<ReadAnswer> = kind === "gst" ? GstAnswer : kind === "udyam" ? UdyamAnswer : CertificatesAnswer;
  return {
    type: `read_${kind}`,
    promptVersion: READ_DOCUMENT_PROMPT_VERSION,
    instructions,
    input: "Read the attached file.",
    files: [file],
    outputSchema: schema,
    check: (answer) => checkAnswer(kind, answer, now),
    maxOutputTokens: 8_000,
  };
}

// ---- from a checked answer to answers in the form ---------------------------------------

export interface DocumentRef {
  id: string;
  name: string;
}

/** A recognised document of the wrong kind (e.g. a bank letter in the GST slot) fills nothing. */
export function wrongKind(kind: ReadKind, answer: ReadAnswer): boolean {
  if (kind === "gst") return !(answer as GstAnswer).is_gst_certificate;
  if (kind === "udyam") return !(answer as UdyamAnswer).is_udyam_certificate;
  return false;
}

const ENV_KIND: Partial<Record<CertificateKind, string>> = {
  gots: ENV_CERTS[0],
  oeko_tex: ENV_CERTS[1],
  organic: ENV_CERTS[2],
  iso_14001: ENV_CERTS[3],
  bis: ENV_CERTS[4],
};
const SOCIAL_KIND: Partial<Record<CertificateKind, string>> = {
  fair_trade: SOCIAL_CERTS[0],
  sa8000: SOCIAL_CERTS[1],
  wfto: SOCIAL_CERTS[2],
};

/** The answers a checked document gives, by question key. Only called on answers that passed `checkAnswer`. */
export function proposalsFrom(kind: ReadKind, answer: ReadAnswer, doc: DocumentRef, now: Date): Proposal[] {
  if (wrongKind(kind, answer)) return [];
  const out: Proposal[] = [];
  const add = (key: string, value: string | string[] | null, fact: Fact | null) => {
    if (value === null || fact === null) return;
    if (Array.isArray(value) ? value.length === 0 : value.trim() === "") return;
    out.push({ key, value, documentId: doc.id, documentName: doc.name, quote: fact.quote });
  };

  if (kind === "gst") {
    const a = answer as GstAnswer;
    add("q1_1_legal_name", a.legal_name?.value.trim() ?? null, a.legal_name);
    if (a.trade_name && (!a.legal_name || plain(a.trade_name.value) !== plain(a.legal_name.value))) add("q1_2_brand_name", a.trade_name.value.trim(), a.trade_name);
    const gstin = a.gstin ? validGstin(a.gstin.value) : null;
    add("q5_1_gst_registered", gstin ? GST_YES : null, a.gstin);
    add("q1_9_gstin", gstin, a.gstin);
    add("q1_4_district", a.district && labelledDistrict(a.district) ? a.district.value.trim() : null, a.district);
    add("q1_5_state", a.state ? stateOf(a.state.value) : null, a.state);
  } else if (kind === "udyam") {
    const a = answer as UdyamAnswer;
    add("q1_1_legal_name", a.enterprise_name?.value.trim() ?? null, a.enterprise_name);
    const udyam = a.udyam_number ? validUdyam(a.udyam_number.value) : null;
    add("q5_2_udyam_registered", udyam ? UDYAM_YES : null, a.udyam_number);
    add("q1_8_udyam", udyam, a.udyam_number);
    add("q1_3_year_founded", a.date_of_incorporation ? yearOf(a.date_of_incorporation.value, now) : null, a.date_of_incorporation);
    add("q1_4_district", a.district?.value.trim() ?? null, a.district);
    add("q1_5_state", a.state ? stateOf(a.state.value) : null, a.state);
  } else {
    const a = answer as CertificatesAnswer;
    for (const c of a.certificates) {
      const env = ENV_KIND[c.kind];
      const social = SOCIAL_KIND[c.kind];
      if (env) add("q3_6_environmental_certs", [env], c.name);
      if (social) add("q4_7_social_certs", [social], c.name);
      if (c.kind === "gi_tag") {
        add("q6_4_gi_tag_held", GI_YES, c.name);
        add("q6_5_gi_tag_name", c.gi_tag_name?.value.trim() ?? null, c.gi_tag_name);
      }
      if (c.kind === "pehchaan") {
        add("q6_6_pehchaan_card", PEHCHAAN_YES, c.name);
        add("q6_7_pehchaan_card_number", c.pehchaan_number?.value.trim() ?? null, c.pehchaan_number);
      }
      if (c.kind === "craftmark") add("q6_8_craftmark_cert", CRAFTMARK_YES, c.name);
    }
  }
  return out;
}

/**
 * All documents' answers together, in the order to apply them (the first
 * value for a question wins): GST first (its legal name is the official
 * one), then Udyam, then certificates; but the founding year comes from
 * Udyam's date of incorporation (GST's dates are when GST began for the
 * business, often July 2017, not its founding). Certificate lists for one
 * question are joined into one.
 */
export function combine(reads: readonly { kind: ReadKind; proposals: readonly Proposal[] }[]): Proposal[] {
  const order: ReadKind[] = ["gst", "udyam", "certificates"];
  const rank = (kind: ReadKind, key: string) => (key === "q1_3_year_founded" && kind === "udyam" ? -1 : order.indexOf(kind)); // kept should GST ever give a year
  const all = reads.flatMap((r) => r.proposals.map((p) => ({ kind: r.kind, p })));
  const sorted = all
    .map((entry, index) => ({ ...entry, index }))
    .sort((a, b) => rank(a.kind, a.p.key) - rank(b.kind, b.p.key) || a.index - b.index);
  const out: Proposal[] = [];
  for (const { p } of sorted) {
    const same = Array.isArray(p.value) ? out.find((o) => o.key === p.key && Array.isArray(o.value)) : undefined;
    if (same && Array.isArray(same.value) && Array.isArray(p.value)) {
      for (const v of p.value) if (!same.value.includes(v)) same.value = [...same.value, v];
      same.parts = [...(same.parts ?? []), { documentId: p.documentId, documentName: p.documentName, values: [...p.value] }];
    } else if (Array.isArray(p.value)) {
      out.push({ ...p, value: [...p.value], parts: [{ documentId: p.documentId, documentName: p.documentName, values: [...p.value] }] });
    } else out.push({ ...p });
  }
  return out;
}
