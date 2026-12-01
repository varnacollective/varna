import { coreName, normaliseCompanyName, similarity } from "@/agents/list/core/names";
import type { EditableField, ReviewSupplier } from "./types";

/**
 * A hotel sends its list again, updated (any format or layout). After the
 * new file is read as usual, this compares its suppliers with the hotel's
 * suppliers already saved, by data alone:
 *
 *   sure match     same email, or the same company name
 *   possible       a very similar name: a person confirms (rows are never merged blindly)
 *
 * and says, per supplier, what changed. A value missing from the new file is
 * never taken as "delete it": only new or different values count.
 * No database access here.
 */

export type Supplier = Pick<
  ReviewSupplier,
  | "id"
  | "upload_id"
  | "company_name"
  | "contact_name"
  | "email"
  | "other_emails"
  | "phone"
  | "city"
  | "state"
  | "category"
  | "invitation_id"
>;

export const COMPARED_FIELDS = ["company_name", "contact_name", "email", "phone", "city", "state", "category"] as const satisfies readonly EditableField[];
export type ComparedField = (typeof COMPARED_FIELDS)[number];

export type FieldChanges = Partial<Record<ComparedField, { from: string | null; to: string }>>;

export interface Match {
  /** The supplier in the new list. */
  fresh: Supplier;
  /** The supplier already saved for the hotel. */
  existing: Supplier;
  sure: boolean;
  changes: FieldChanges;
}

export interface ListComparison {
  /** Same supplier, nothing new. */
  unchanged: Match[];
  /** Same supplier (sure), with new or different values. */
  changed: Match[];
  /** Maybe the same supplier (similar name): a person confirms. */
  possible: Match[];
  /** Not among the hotel's suppliers. */
  added: Supplier[];
  /** The earlier list most of the matches came from, if any. */
  previousUploadId: string | null;
  /** Suppliers of that earlier list that are not in the new one. */
  missing: Supplier[];
}

const SIMILAR = 0.9;

const emailsOf = (s: Supplier) =>
  [s.email, ...s.other_emails].map((e) => e?.trim().toLowerCase() ?? "").filter(Boolean);
const nameOf = (s: Supplier) => (s.company_name ? coreName(normaliseCompanyName(s.company_name)) : "");
const digits = (v: string) => v.replace(/\D/g, "").slice(-10);
const clean = (v: string | null) => v?.replace(/\s+/g, " ").trim() ?? "";

/** True when two values mean the same (case, spaces, and phone formatting aside). */
function same(field: ComparedField, a: string, b: string): boolean {
  if (field === "phone") return digits(a) === digits(b);
  // "SUNRISE LINEN CO." is "Sunrise Linen Co": compared like the duplicate check does.
  if (field === "company_name") return coreName(normaliseCompanyName(a)) === coreName(normaliseCompanyName(b));
  return a.toLowerCase() === b.toLowerCase();
}

export function changesBetween(existing: Supplier, fresh: Supplier): FieldChanges {
  const changes: FieldChanges = {};
  for (const field of COMPARED_FIELDS) {
    const to = clean(fresh[field]);
    const from = clean(existing[field]);
    // An empty cell in the new file is not a deletion.
    if (!to || (from && same(field, from, to))) continue;
    changes[field] = { from: existing[field], to };
  }
  return changes;
}

export function compareLists(fresh: readonly Supplier[], existing: readonly Supplier[]): ListComparison {
  const taken = new Set<string>();
  const byEmail = new Map<string, Supplier[]>();
  const byName = new Map<string, Supplier[]>();
  for (const s of existing) {
    for (const e of emailsOf(s)) byEmail.set(e, [...(byEmail.get(e) ?? []), s]);
    const n = nameOf(s);
    if (n) byName.set(n, [...(byName.get(n) ?? []), s]);
  }
  const free = (list: readonly Supplier[] | undefined) => (list ?? []).filter((s) => !taken.has(s.id));

  const matches: Match[] = [];
  const unmatched: Supplier[] = [];
  // Sure matches first, so a weaker guess never takes a supplier a sure match needs.
  for (const row of fresh) {
    const name = nameOf(row);
    const byMail = emailsOf(row).flatMap((e) => free(byEmail.get(e)));
    // Several share the email (a shared inbox): prefer the one with the same name.
    const sure = byMail.find((s) => nameOf(s) === name) ?? (byMail.length === 1 ? byMail[0] : undefined) ?? free(byName.get(name))[0];
    if (sure) {
      taken.add(sure.id);
      matches.push({ fresh: row, existing: sure, sure: true, changes: changesBetween(sure, row) });
    } else {
      unmatched.push(row);
    }
  }
  const added: Supplier[] = [];
  for (const row of unmatched) {
    const name = nameOf(row);
    const guess = name
      ? existing
          .filter((s) => !taken.has(s.id) && nameOf(s) !== "")
          .map((s) => ({ s, score: similarity(nameOf(s), name) }))
          .filter((c) => c.score >= SIMILAR)
          .sort((a, b) => b.score - a.score)[0]?.s
      : undefined;
    if (guess) {
      taken.add(guess.id);
      matches.push({ fresh: row, existing: guess, sure: false, changes: changesBetween(guess, row) });
    } else {
      added.push(row);
    }
  }

  // The earlier version: the list most matches came from.
  const counts = new Map<string, number>();
  for (const m of matches) counts.set(m.existing.upload_id, (counts.get(m.existing.upload_id) ?? 0) + 1);
  const previousUploadId = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  const missing = previousUploadId ? existing.filter((s) => s.upload_id === previousUploadId && !taken.has(s.id)) : [];

  const hasChanges = (m: Match) => Object.keys(m.changes).length > 0;
  return {
    unchanged: matches.filter((m) => m.sure && !hasChanges(m)),
    changed: matches.filter((m) => m.sure && hasChanges(m)),
    possible: matches.filter((m) => !m.sure),
    added,
    previousUploadId,
    missing,
  };
}
