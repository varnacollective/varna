import { z } from "zod/v4";
import type { Answers } from "@/lib/assessment/questions";
import { normalId, type FoundNumber, type IdKind } from "./ids";
import { DOCUMENT_TYPES } from "./document-types";
import type { Grade, RegisterRow } from "./register";
import { namesMatch } from "./register";

/**
 * Checking registration numbers against the government registers (GST,
 * Udyam, FSSAI, MCA), so a forged or someone else's certificate is caught.
 *
 * Two ways, one result:
 * - manual (the default): the reviewer opens the register's public search,
 *   types the number and the captcha, compares, and records Matches,
 *   Doesn't match, Not found, Cancelled or Couldn't check.
 * - automatic (`SCORING_REGISTRY_CHECKS=automatic`, once a paid provider is
 *   set up): a `RegistryProvider` fetches the record and code compares it.
 *   Anything the provider can't check falls back to manual.
 * A number that doesn't match, isn't found or is cancelled sends its
 * documents to grade D: possible forgery, a hard stop for a person.
 */

export const GOVERNMENT_KINDS = ["gstin", "udyam", "fssai", "cin"] as const;
/** Certificates, checked on the certifier's public list (never automatic yet). */
export const CERTIFICATE_KINDS = ["gots", "oekotex", "iso", "bis", "issuer"] as const;
export const REGISTRY_KINDS = [...GOVERNMENT_KINDS, ...CERTIFICATE_KINDS] as const;
export type RegistryKind = (typeof REGISTRY_KINDS)[number];
export type CertificateKind = (typeof CERTIFICATE_KINDS)[number];

export interface Portal {
  register: string;
  /** null: no single public list (the reviewer finds the issuer's own). */
  url: string | null;
  steps: string;
}

/** The free public searches, for the manual check. */
export const PORTALS: Readonly<Record<RegistryKind, Portal>> = {
  gstin: {
    register: "GST portal",
    url: "https://services.gst.gov.in/services/searchtp",
    steps: "Type the GSTIN and the captcha, then Search. Compare the legal and trade name, the state, and that the status is Active.",
  },
  udyam: {
    register: "Udyam portal",
    url: "https://udyamregistration.gov.in/",
    steps: "Open Print/Verify, then Verify Udyam Registration Number. Type the number with its hyphens and the captcha. Compare the enterprise name, its type (micro, small, medium) and the state.",
  },
  fssai: {
    register: "FSSAI FoSCoS",
    url: "https://foscos.fssai.gov.in/",
    steps: "Open FBO Search, search by licence or registration number with the captcha. Compare the business name, the address, and that it is still valid.",
  },
  cin: {
    register: "MCA master data",
    url: "https://www.mca.gov.in/content/mca/global/en/mca/master-data/MDS.html",
    steps: "Open View Company or LLP Master Data, type the CIN and the captcha. Compare the company name, the state of the registered office, and that the status is Active.",
  },
  gots: {
    register: "GOTS database",
    url: "https://global-standards.org/suppliers/certified-suppliers",
    steps: "Paste the certificate number or the company name into the first box (Free Text) and click Search for suppliers. Check it is listed and its scope certificate is valid today. Not listed means not certified (the database is still being updated, so if it's missing, ask the certifier). If it's wrong, use Change to make it count less..",
  },
  oekotex: {
    register: "OEKO-TEX Label Check",
    url: "https://www.oeko-tex.com/",
    steps: "Open Label Check and type the certificate number. Check the owner's name and that it is valid. \"Does not exist\" means not genuine.",
  },
  iso: {
    register: "IAF CertSearch",
    url: "https://www.iafcertsearch.org/",
    steps: "Search the certificate number or the company name. Check the standard, the name and that the status is valid. Not every certifier lists there: if it's missing, check the certifier's own website. If it's wrong, use Change to make it count less.",
  },
  bis: {
    register: "BIS licence search",
    url: "https://www.manakonline.in/MANAK/ApplicationLicenceRelatedrpt",
    steps: "Search the licence number (CM/L or R-number). Check the firm's name and that the status is Operative, not suspended or expired.",
  },
  issuer: {
    register: "certifier's own website",
    url: null,
    steps: "Find the certifier named on the certificate and use the certificate search on its website. Check the name and that it is valid today.",
  },
};

const isGovernmentKind = (kind: string): kind is (typeof GOVERNMENT_KINDS)[number] => (GOVERNMENT_KINDS as readonly string[]).includes(kind);
export const isCertificateKind = (kind: RegistryKind): kind is CertificateKind => (CERTIFICATE_KINDS as readonly string[]).includes(kind);

/** One number to look up, with what the register should show. */
export interface RegistryLookup {
  kind: RegistryKind;
  number: string;
  foundIn: string[];
  /** The names the register's record should carry (legal, brand). */
  expectNames: string[];
  portal: Portal;
}

/** The registration numbers in the answers and on the documents. */
export function foundNumbers(answers: Answers, register: readonly RegisterRow[]): FoundNumber[] {
  const found: FoundNumber[] = [];
  const answer = (key: string, kind: IdKind) => {
    const v = answers[key];
    if (typeof v === "string" && v.trim() !== "") found.push({ kind, value: v, foundIn: "the answers" });
  };
  answer("q1_9_gstin", "gstin");
  answer("q1_8_udyam", "udyam");
  for (const row of register) {
    for (const n of row.numbers) {
      if (n.kind === "gstin" || n.kind === "pan" || n.kind === "udyam" || n.kind === "cin" || n.kind === "fssai") {
        found.push({ kind: n.kind, value: n.value, foundIn: row.fileName });
      }
    }
  }
  return found;
}

/** Each valid registration number once: invalid ones fail the free checks instead. */
export function registryLookups(found: readonly FoundNumber[], names: readonly string[]): RegistryLookup[] {
  const lookups: RegistryLookup[] = [];
  for (const f of found) {
    if (!isGovernmentKind(f.kind)) continue;
    const number = normalId(f.kind, f.value);
    if (!number) continue;
    const same = lookups.find((l) => l.kind === f.kind && l.number === number);
    if (same) {
      if (!same.foundIn.includes(f.foundIn)) same.foundIn.push(f.foundIn);
    } else {
      lookups.push({ kind: f.kind, number, foundIn: [f.foundIn], expectNames: names.filter((n) => n.trim() !== ""), portal: PORTALS[f.kind] });
    }
  }
  return lookups;
}

/**
 * Which public list a certificate is checked on, and the number to look
 * up (its certificate number, or the file when none is printed). Only
 * independent certificates (grade class "accredited") that were read.
 */
export function certificateCheck(row: RegisterRow): { kind: CertificateKind; number: string } | null {
  if (row.status !== "Seen and read" || DOCUMENT_TYPES[row.type].gradeClass !== "accredited") return null;
  const text = `${row.title ?? ""} ${row.issuer ?? ""} ${row.fileName}`;
  const kind: CertificateKind =
    row.type === "iso_14001" || row.type === "iso_45001" || (row.type === "quality_certificate" && /\bISO\b/i.test(text)) ? "iso"
    : row.type === "bis_certificate" ? "bis"
    : /GOTS|Global Organic Textile/i.test(text) ? "gots"
    : /OEKO.?TEX/i.test(text) ? "oekotex"
    : "issuer";
  const printed = row.numbers.find((n) => n.kind === "certificate")?.value.trim();
  return { kind, number: (printed || `file ${row.fileName}`).slice(0, 120) };
}

/** Each certificate to look up on its public list, once per number. */
export function certificateLookups(register: readonly RegisterRow[], names: readonly string[]): RegistryLookup[] {
  const lookups: RegistryLookup[] = [];
  for (const row of register) {
    const check = certificateCheck(row);
    if (!check) continue;
    const same = lookups.find((l) => l.kind === check.kind && l.number === check.number);
    if (same) {
      if (!same.foundIn.includes(row.fileName)) same.foundIn.push(row.fileName);
      continue;
    }
    const base = PORTALS[check.kind];
    const direct = check.kind === "oekotex" && !check.number.startsWith("file ") ? `https://www.oeko-tex.com/v/${encodeURIComponent(check.number)}` : null;
    lookups.push({ kind: check.kind, number: check.number, foundIn: [row.fileName], expectNames: names.filter((n) => n.trim() !== ""), portal: direct ? { ...base, url: direct } : base });
  }
  return lookups;
}

// ---- results --------------------------------------------------------------------

export const REGISTRY_OUTCOMES = ["matches", "doesnt_match", "not_found", "cancelled", "couldnt_check"] as const;
export type RegistryOutcome = (typeof REGISTRY_OUTCOMES)[number];

export const OUTCOME_LABELS: Readonly<Record<RegistryOutcome, string>> = {
  matches: "Matches",
  doesnt_match: "Doesn't match",
  not_found: "Not found",
  cancelled: "Cancelled",
  couldnt_check: "Couldn't check",
};

export const RegistryResult = z.strictObject({
  kind: z.enum(REGISTRY_KINDS),
  number: z.string().min(1).max(120),
  outcome: z.enum(REGISTRY_OUTCOMES),
  method: z.enum(["manual", "automatic"]),
  /** The reviewer's user id, or the provider's name. */
  checkedBy: z.string().min(1).max(200),
  checkedAt: z.iso.datetime(),
  note: z.string().max(1000).nullable(),
  /** What the register showed, when a provider fetched it. */
  record: z.strictObject({ name: z.string().nullable(), status: z.string().nullable(), state: z.string().nullable() }).nullable(),
});
export type RegistryResult = z.infer<typeof RegistryResult>;

/** A reviewer's check on the public search. */
export function manualResult(lookup: RegistryLookup, outcome: RegistryOutcome, checkedBy: string, note: string | null, now: Date): RegistryResult {
  return RegistryResult.parse({ kind: lookup.kind, number: lookup.number, outcome, method: "manual", checkedBy, checkedAt: now.toISOString(), note: note?.trim() || null, record: null });
}

// ---- automatic --------------------------------------------------------------------

/** What a register holds for a number, as a provider returns it. */
export interface RegistryRecord {
  names: string[];
  /** Status as the register writes it ("Active", "Cancelled"…). */
  status: string | null;
  /** false when cancelled, suspended or struck off; null when unknown. */
  active: boolean | null;
  state: string | null;
}

/** A paid verification service. Not set up yet: the check is manual until it is. */
export interface RegistryProvider {
  readonly name: string;
  supports(kind: RegistryKind): boolean;
  /** null = the register has no such number. Throws when the service fails. */
  lookUp(kind: RegistryKind, number: string): Promise<RegistryRecord | null>;
}

export type RegistryMode = "manual" | "automatic";

/** The switch: `SCORING_REGISTRY_CHECKS=automatic` turns on automatic checks; anything else is manual. */
export function registryMode(env: Readonly<Record<string, string | undefined>>): RegistryMode {
  return env.SCORING_REGISTRY_CHECKS?.trim().toLowerCase() === "automatic" ? "automatic" : "manual";
}

/** Code, not the provider, decides whether the record matches. */
export function compareRecord(lookup: RegistryLookup, record: RegistryRecord | null): { outcome: RegistryOutcome; note: string | null } {
  if (record === null) return { outcome: "not_found", note: `The ${lookup.portal.register} has no ${lookup.number}.` };
  if (record.active === false) return { outcome: "cancelled", note: `The ${lookup.portal.register} shows it as ${record.status ?? "not active"}.` };
  const matched = lookup.expectNames.length === 0 || record.names.some((n) => namesMatch(n, ...lookup.expectNames));
  if (!matched) return { outcome: "doesnt_match", note: `Registered to ${record.names.join(" / ") || "no name"}, not ${lookup.expectNames.join(" / ")}.` };
  return { outcome: "matches", note: null };
}

export interface RegistryRun {
  results: RegistryResult[];
  /** Numbers left for a person to check on the public search, and why. */
  manual: { lookup: RegistryLookup; reason: string }[];
}

export async function checkRegistries(lookups: readonly RegistryLookup[], mode: RegistryMode, provider: RegistryProvider | null, now: Date): Promise<RegistryRun> {
  const run: RegistryRun = { results: [], manual: [] };
  for (const lookup of lookups) {
    if (mode === "manual") {
      run.manual.push({ lookup, reason: "Automatic checks are off." });
      continue;
    }
    if (!provider) {
      run.manual.push({ lookup, reason: "Automatic checks are on, but no verification service is set up." });
      continue;
    }
    if (!provider.supports(lookup.kind)) {
      run.manual.push({ lookup, reason: `${provider.name} doesn't check ${lookup.portal.register} numbers.` });
      continue;
    }
    try {
      const record = await provider.lookUp(lookup.kind, lookup.number);
      const { outcome, note } = compareRecord(lookup, record);
      run.results.push(RegistryResult.parse({
        kind: lookup.kind, number: lookup.number, outcome, method: "automatic", checkedBy: provider.name, checkedAt: now.toISOString(), note,
        record: record && { name: record.names[0] ?? null, status: record.status, state: record.state },
      }));
    } catch (error) {
      run.manual.push({ lookup, reason: `${provider.name} failed (${error instanceof Error ? error.message : "unknown error"}).` });
    }
  }
  return run;
}

// ---- results into the register --------------------------------------------------------

const FAILED: readonly RegistryOutcome[] = ["doesnt_match", "not_found", "cancelled"];

/** A certificate with no printed number is keyed by its file. */
const shown = (number: string) => (number.startsWith("file ") ? `the certificate in ${number.slice(5)}` : number);

/**
 * Each document carrying a checked number takes the result: a failed check
 * sends it to grade D (possible forgery); an unchecked one is noted. The
 * latest result for a number counts.
 */
export function applyRegistryResults(register: readonly RegisterRow[], results: readonly RegistryResult[]): { register: RegisterRow[]; flags: string[] } {
  const flags: string[] = [];
  const latest = new Map<string, RegistryResult>();
  for (const r of [...results].sort((a, b) => a.checkedAt.localeCompare(b.checkedAt))) latest.set(`${r.kind}:${r.number}`, r);

  for (const r of latest.values()) {
    if (FAILED.includes(r.outcome)) {
      flags.push(`Hard stop: ${PORTALS[r.kind].register} says ${OUTCOME_LABELS[r.outcome].toLowerCase()} for ${shown(r.number)}${r.note ? ` (${r.note})` : ""}. The documents carrying it may not be genuine; a person must look at this.`);
    }
  }

  const rows = register.map((row): RegisterRow => {
    const issues = [...row.issues];
    let grade: Grade = row.grade;
    const keys: { kind: RegistryKind; number: string }[] = [];
    for (const n of row.numbers) {
      if (!isGovernmentKind(n.kind)) continue;
      const number = normalId(n.kind, n.value);
      if (number) keys.push({ kind: n.kind, number });
    }
    const certificate = certificateCheck(row);
    if (certificate) keys.push(certificate);
    for (const { kind, number } of keys) {
      const result = latest.get(`${kind}:${number}`);
      const register = PORTALS[kind].register;
      if (!result && isCertificateKind(kind)) continue; // a link for the reviewer, not a recorded check
      if (!result || result.outcome === "couldnt_check") {
        issues.push(`${shown(number)} not yet checked on the ${register}.`);
      } else if (FAILED.includes(result.outcome)) {
        issues.push(`${register}: ${OUTCOME_LABELS[result.outcome]} for ${shown(number)}${result.note ? ` (${result.note})` : ""}. May not be genuine.`);
        grade = "D";
      }
    }
    return { ...row, grade, issues };
  });
  return { register: rows, flags };
}
