import { validGstin, validUdyam } from "@/agents/documents/read-document";
import type { INDIAN_STATES } from "@/lib/assessment/questions";

/**
 * Free checks on a business's registration numbers, with no outside service:
 * formats and check characters, the PAN inside the GSTIN against every other
 * PAN, the kind of holder the PAN shows against the legal name, states and
 * years written into the numbers against the answers, and the same number
 * everywhere it appears. A failed check is a sign the number is wrong or the
 * document isn't genuine; "check" is worth a person's look.
 */

type State = (typeof INDIAN_STATES)[number];

/** Each state's GST code and the two-letter codes Udyam numbers and CINs use (old and alternative codes too). */
export const STATE_CODES: Readonly<Record<State, { gst: readonly string[]; letters: readonly string[] }>> = {
  "Andaman and Nicobar Islands": { gst: ["35"], letters: ["AN"] },
  "Andhra Pradesh": { gst: ["37", "28"], letters: ["AP"] },
  "Arunachal Pradesh": { gst: ["12"], letters: ["AR"] },
  Assam: { gst: ["18"], letters: ["AS"] },
  Bihar: { gst: ["10"], letters: ["BR"] },
  Chandigarh: { gst: ["04"], letters: ["CH"] },
  Chhattisgarh: { gst: ["22"], letters: ["CG", "CT"] },
  "Dadra and Nagar Haveli and Daman and Diu": { gst: ["26", "25"], letters: ["DN", "DD", "DH"] },
  "Delhi (NCT)": { gst: ["07"], letters: ["DL"] },
  Goa: { gst: ["30"], letters: ["GA"] },
  Gujarat: { gst: ["24"], letters: ["GJ"] },
  Haryana: { gst: ["06"], letters: ["HR"] },
  "Himachal Pradesh": { gst: ["02"], letters: ["HP"] },
  "Jammu and Kashmir": { gst: ["01"], letters: ["JK"] },
  Jharkhand: { gst: ["20"], letters: ["JH"] },
  Karnataka: { gst: ["29"], letters: ["KA"] },
  Kerala: { gst: ["32"], letters: ["KL"] },
  Ladakh: { gst: ["38"], letters: ["LA"] },
  Lakshadweep: { gst: ["31"], letters: ["LD"] },
  "Madhya Pradesh": { gst: ["23"], letters: ["MP"] },
  Maharashtra: { gst: ["27"], letters: ["MH"] },
  Manipur: { gst: ["14"], letters: ["MN"] },
  Meghalaya: { gst: ["17"], letters: ["ML"] },
  Mizoram: { gst: ["15"], letters: ["MZ"] },
  Nagaland: { gst: ["13"], letters: ["NL"] },
  Odisha: { gst: ["21"], letters: ["OD", "OR"] },
  Puducherry: { gst: ["34"], letters: ["PY"] },
  Punjab: { gst: ["03"], letters: ["PB"] },
  Rajasthan: { gst: ["08"], letters: ["RJ"] },
  Sikkim: { gst: ["11"], letters: ["SK"] },
  "Tamil Nadu": { gst: ["33"], letters: ["TN"] },
  Telangana: { gst: ["36"], letters: ["TS", "TG"] },
  Tripura: { gst: ["16"], letters: ["TR"] },
  "Uttar Pradesh": { gst: ["09"], letters: ["UP"] },
  Uttarakhand: { gst: ["05"], letters: ["UK", "UR", "UT"] },
  "West Bengal": { gst: ["19"], letters: ["WB"] },
};

const STATES = Object.keys(STATE_CODES) as State[];
const stateByGst = (code: string): State | null => STATES.find((s) => STATE_CODES[s].gst.includes(code)) ?? null;
const stateByLetters = (code: string): State | null => STATES.find((s) => STATE_CODES[s].letters.includes(code)) ?? null;

// ---- formats ------------------------------------------------------------------

const clean = (raw: string) => raw.replace(/[\s.]+/g, "").toUpperCase();

/** The PAN's fourth letter: who holds it. */
export const PAN_HOLDERS: Readonly<Record<string, string>> = {
  A: "an association of persons",
  B: "a body of individuals",
  C: "a company",
  F: "a firm or LLP",
  G: "a government body",
  H: "a Hindu undivided family",
  J: "an artificial juridical person",
  L: "a local authority",
  P: "an individual (proprietor)",
  T: "a trust",
};

export function validPan(raw: string): string | null {
  const pan = clean(raw);
  return /^[A-Z]{3}[ABCFGHJLPT][A-Z]\d{4}[A-Z]$/.test(pan) ? pan : null;
}

/** The PAN written inside a GSTIN (characters 3 to 12). */
export const panOfGstin = (gstin: string): string => gstin.slice(2, 12);

/** The 14-digit FSSAI number: 1… for a licence, 2… for a registration. */
export function validFssai(raw: string): string | null {
  const n = clean(raw);
  return /^[12]\d{13}$/.test(n) ? n : null;
}

export const CIN_KINDS: Readonly<Record<string, string>> = {
  PTC: "private limited company",
  PLC: "public limited company",
  OPC: "one person company",
  NPL: "not-for-profit company",
  FTC: "subsidiary of a foreign company",
  FLC: "public subsidiary of a foreign company",
  GOI: "central government company",
  SGC: "state government company",
  GAP: "public company limited by guarantee",
  ULL: "unlimited public company",
  ULT: "unlimited private company",
};

export interface Cin {
  value: string;
  /** Two letters for the state of the registered office. */
  stateLetters: string;
  year: number;
  kind: string;
}

/** A Corporate Identification Number, read: L/U, industry code, state, year, kind, serial number. */
export function parseCin(raw: string): Cin | null {
  const value = clean(raw);
  const m = /^[LU]\d{5}([A-Z]{2})(\d{4})([A-Z]{3})\d{6}$/.exec(value);
  if (!m?.[1] || !m[2] || !m[3]) return null;
  return { value, stateLetters: m[1], year: Number(m[2]), kind: m[3] };
}

// ---- the checks -----------------------------------------------------------------

export type IdKind = "gstin" | "pan" | "udyam" | "cin" | "fssai";
export const ID_KINDS: readonly IdKind[] = ["gstin", "pan", "udyam", "cin", "fssai"];

/** A registration number as written, and where: a file name, or "the answers". */
export interface FoundNumber {
  kind: IdKind;
  value: string;
  foundIn: string;
}

export interface IdFacts {
  legalName: string;
  state: string | null;
  yearFounded: number | null;
}

export type CheckResult = "passed" | "failed" | "check";

export interface IdCheck {
  label: string;
  result: CheckResult;
  detail: string;
}

const LABEL: Readonly<Record<IdKind, string>> = { gstin: "GSTIN", pan: "PAN", udyam: "Udyam number", cin: "CIN", fssai: "FSSAI number" };

/** The number in its standard form, or null if its format is wrong. */
export function normalId(kind: IdKind, value: string): string | null {
  switch (kind) {
    case "gstin":
      return validGstin(value);
    case "pan":
      return validPan(value);
    case "udyam":
      return validUdyam(value);
    case "cin":
      return parseCin(value)?.value ?? null;
    case "fssai":
      return validFssai(value);
  }
}

const FORMAT: Readonly<Record<IdKind, string>> = {
  gstin: "15 characters with a matching check character",
  pan: "5 letters, 4 digits, 1 letter",
  udyam: "UDYAM-XX-00-0000000",
  cin: "21 characters: L or U, industry code, state, year, kind, number",
  fssai: "14 digits starting with 1 or 2",
};

interface Valid {
  kind: IdKind;
  value: string;
  foundIn: string[];
}

/** Every valid number, once, with all the places it was found. */
function distinct(found: readonly FoundNumber[]): Valid[] {
  const out: Valid[] = [];
  for (const f of found) {
    const value = normalId(f.kind, f.value);
    if (!value) continue;
    const same = out.find((v) => v.kind === f.kind && v.value === value);
    if (same) {
      if (!same.foundIn.includes(f.foundIn)) same.foundIn.push(f.foundIn);
    } else out.push({ kind: f.kind, value, foundIn: [f.foundIn] });
  }
  return out;
}

const where = (v: Valid) => v.foundIn.join(", ");
const list = (vs: readonly Valid[]) => vs.map((v) => `${v.value} (${where(v)})`).join(", ");

/** What a business's legal name says it is, if anything. */
function structureOf(name: string): "company" | "llp" | null {
  if (/\bl\.?\s*l\.?\s*p\b/i.test(name)) return "llp";
  if (/\b(private|pvt)\b.*\b(limited|ltd)\b|\b(limited|ltd)\.?\s*$/i.test(name)) return "company";
  return null;
}

/** The letter a company's or firm's PAN takes from its name: the first, after "M/s" and "The". */
function nameInitial(name: string): string | null {
  const words = name.toUpperCase().replace(/[^A-Z0-9 ]+/g, " ").split(/\s+/).filter((w) => w !== "" && w !== "M" && w !== "S" && w !== "MS" && w !== "THE");
  return words[0]?.charAt(0) ?? null;
}

export function checkIds(found: readonly FoundNumber[], facts: IdFacts, now: Date): IdCheck[] {
  const checks: IdCheck[] = [];
  const add = (label: string, result: CheckResult, detail: string) => checks.push({ label, result, detail });

  // 1. Formats.
  for (const f of found) {
    if (!normalId(f.kind, f.value)) add(`${LABEL[f.kind]} format`, "failed", `"${f.value}" (${f.foundIn}) isn't a ${LABEL[f.kind]} (${FORMAT[f.kind]}): mistyped, or not genuine.`);
  }
  const valid = distinct(found);
  const of = (kind: IdKind) => valid.filter((v) => v.kind === kind);
  const gstins = of("gstin");
  const udyams = of("udyam");
  const cins = of("cin");

  // 2. The same number everywhere.
  if (gstins.length > 1) add("One GSTIN", "check", `Different GSTINs: ${list(gstins)}. A business has one per state it trades in; check they are all this business's.`);
  if (udyams.length > 1) add("One Udyam number", "failed", `Different Udyam numbers: ${list(udyams)}. A business has only one.`);
  if (cins.length > 1) add("One CIN", "failed", `Different CINs: ${list(cins)}. A company has only one.`);
  for (const v of valid.filter((x) => x.foundIn.length > 1)) add(`Same ${LABEL[v.kind]}`, "passed", `${v.value} is the same in ${where(v)}.`);

  // 3. PANs: the one inside each GSTIN and any printed on its own are the same.
  const pans = [
    ...gstins.map((g) => ({ value: panOfGstin(g.value), from: `inside GSTIN ${g.value}` })),
    ...of("pan").map((p) => ({ value: p.value, from: where(p) })),
  ];
  const panValues = [...new Set(pans.map((p) => p.value))];
  if (panValues.length > 1) {
    add("One PAN", "failed", `Different PANs: ${pans.map((p) => `${p.value} (${p.from})`).join(", ")}. All of one business's GSTINs carry its PAN.`);
  } else if (pans.length > 1) {
    add("One PAN", "passed", `The PAN ${panValues[0] ?? ""} is the same ${pans.map((p) => p.from).join(", ")}.`);
  }

  // 4. What the PAN says the holder is, against the name and the CIN.
  const structure = structureOf(facts.legalName);
  for (const pan of panValues) {
    const holder = pan.charAt(3);
    const is = PAN_HOLDERS[holder] ?? "unknown";
    if (cins.length > 0 && holder !== "C") add("PAN holder", "failed", `There is a CIN (a company), but PAN ${pan} is for ${is}.`);
    else if (structure === "company" && holder !== "C") add("PAN holder", "check", `The name "${facts.legalName}" is a company's, but PAN ${pan} is for ${is}.`);
    else if (structure === "llp" && holder !== "F") add("PAN holder", "check", `The name "${facts.legalName}" is an LLP's, but PAN ${pan} is for ${is}.`);
    else add("PAN holder", "passed", `PAN ${pan} is for ${is}${structure ? ", as the name says" : ""}.`);

    if (holder !== "P") {
      const initial = nameInitial(facts.legalName);
      if (initial && /[A-Z]/.test(initial)) {
        if (pan.charAt(4) === initial) add("PAN and name", "passed", `PAN ${pan}'s fifth letter is the name's first letter (${initial}).`);
        else add("PAN and name", "check", `PAN ${pan}'s fifth letter (${pan.charAt(4)}) is usually the first letter of the holder's name, but "${facts.legalName}" starts with ${initial}. Check whose PAN it is.`);
      }
    }
  }

  // 5. States written into the numbers, against each other and the answers.
  const answered = facts.state;
  const states: { state: State | null; code: string; from: string }[] = [
    ...gstins.map((g) => ({ state: stateByGst(g.value.slice(0, 2)), code: g.value.slice(0, 2), from: `GSTIN ${g.value}` })),
    ...udyams.map((u) => ({ state: stateByLetters(u.value.slice(6, 8)), code: u.value.slice(6, 8), from: `Udyam ${u.value}` })),
  ];
  for (const s of states) {
    if (!s.state) add("State code", "failed", `${s.from} has state code ${s.code}, which belongs to no state.`);
    else if (answered && s.state !== answered) add("State", "check", `${s.from} is registered in ${s.state}, but the answers say ${answered}.`);
    else if (answered) add("State", "passed", `${s.from} is registered in ${s.state}, as answered.`);
  }
  const gstStates = new Set(states.filter((s) => s.from.startsWith("GSTIN") && s.state).map((s) => s.state));
  for (const s of states.filter((x) => x.from.startsWith("Udyam") && x.state)) {
    if (gstStates.size > 0 && !gstStates.has(s.state)) add("Udyam and GST state", "check", `${s.from} is in ${String(s.state)}, but no GSTIN is.`);
  }

  // 6. The CIN: its state, year and kind.
  for (const v of cins) {
    const cin = parseCin(v.value);
    if (!cin) continue;
    const state = stateByLetters(cin.stateLetters);
    if (!state) add("CIN state", "failed", `CIN ${cin.value} has state code ${cin.stateLetters}, which belongs to no state.`);
    else if (answered && state !== answered) add("CIN state", "check", `CIN ${cin.value}: registered office in ${state}, but the answers say ${answered}. Fine if the office is elsewhere.`);
    if (cin.year > now.getUTCFullYear()) add("CIN year", "failed", `CIN ${cin.value} says incorporated in ${String(cin.year)}, which is in the future.`);
    else if (facts.yearFounded !== null && cin.year !== facts.yearFounded) {
      add("CIN year", "check", `CIN ${cin.value} says incorporated in ${String(cin.year)}; the answers say founded in ${String(facts.yearFounded)}.`);
    } else if (facts.yearFounded !== null) add("CIN year", "passed", `CIN ${cin.value} says incorporated in ${String(cin.year)}, as answered.`);
    const kind = CIN_KINDS[cin.kind];
    if (!kind) add("CIN kind", "failed", `CIN ${cin.value} has kind ${cin.kind}, which isn't a company kind.`);
    else if (cin.kind === "PTC" && !/\b(private|pvt)\b/i.test(facts.legalName)) add("CIN kind", "check", `CIN ${cin.value} is a ${kind}, but "${facts.legalName}" has no "Private Limited".`);
    else if (cin.kind === "PLC" && /\b(private|pvt)\b/i.test(facts.legalName)) add("CIN kind", "check", `CIN ${cin.value} is a ${kind}, but "${facts.legalName}" says private.`);
  }

  return checks;
}
