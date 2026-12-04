/**
 * How answers found in documents meet the supplier's own answers.
 *
 * - An empty answer is filled, and marked with the document it came from.
 * - An answer we filled earlier (from the invitation or a document) and the
 *   supplier hasn't changed may be replaced by a document's value.
 * - Anything the supplier typed or picked is never changed: a different value
 *   from a document becomes a suggestion they can use or dismiss.
 *
 * Where each filled answer came from is saved with the answers (`_sources`),
 * and open suggestions too (`_suggestions`), so both survive a reload and are
 * kept with the submission as a record.
 */
import type { Answers } from "./questions";

export const SOURCES_KEY = "_sources";
export const SUGGESTIONS_KEY = "_suggestions";
/** Ids of the files already read, so only new ones are offered for reading. */
export const READ_KEY = "_read_documents";

/** What one file found for a list question (certificates found in several files). */
export interface Part {
  documentId: string;
  documentName: string;
  values: string[];
}

/** A value read from a document, already checked by code. */
export interface Proposal {
  key: string;
  value: string | string[];
  documentId: string;
  documentName: string;
  /** The words on the document the value was read from. */
  quote: string;
  /** For a list: what each file found, when several files add to it. */
  parts?: Part[];
}

export type FieldSource =
  | { from: "invitation"; value: unknown }
  | { from: "document"; value: unknown; documentId: string; documentName: string; quote: string; parts?: Part[] };

type DocumentSource = Extract<FieldSource, { from: "document" }>;

export type Sources = Record<string, FieldSource>;

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function isStringList(v: unknown): v is string[] {
  return Array.isArray(v) && v.every((x) => typeof x === "string");
}

function partsOf(v: unknown): Part[] | undefined {
  if (!Array.isArray(v)) return undefined;
  return v.filter(
    (x): x is Part => isRecord(x) && typeof x.documentId === "string" && typeof x.documentName === "string" && isStringList(x.values),
  );
}

export function sourcesOf(answers: Answers): Sources {
  const raw = answers[SOURCES_KEY];
  if (!isRecord(raw)) return {};
  const sources: Sources = {};
  for (const [key, s] of Object.entries(raw)) {
    if (!isRecord(s)) continue;
    if (s.from === "invitation") sources[key] = { from: "invitation", value: s.value };
    else if (s.from === "document" && typeof s.documentId === "string" && typeof s.documentName === "string" && typeof s.quote === "string") {
      const parts = partsOf(s.parts);
      sources[key] = { from: "document", value: s.value, documentId: s.documentId, documentName: s.documentName, quote: s.quote, ...(parts ? { parts } : {}) };
    }
  }
  return sources;
}

function isProposal(v: unknown): v is Proposal {
  if (!isRecord(v)) return false;
  const value = v.value;
  return (
    typeof v.key === "string" &&
    (typeof value === "string" || isStringList(value)) &&
    typeof v.documentId === "string" &&
    typeof v.documentName === "string" &&
    typeof v.quote === "string"
  );
}

export function suggestionsOf(answers: Answers): Proposal[] {
  const raw = answers[SUGGESTIONS_KEY];
  return Array.isArray(raw) ? raw.filter(isProposal) : [];
}

function isEmpty(v: unknown): boolean {
  if (v === undefined || v === null) return true;
  if (typeof v === "string") return v.trim() === "";
  if (Array.isArray(v)) return v.length === 0;
  return false;
}

/** Same answer, ignoring case and spacing in text and order in lists. */
export function sameAnswer(a: unknown, b: unknown): boolean {
  const norm = (v: unknown): string => {
    if (Array.isArray(v)) return v.map(norm).sort().join("\u0000");
    if (typeof v === "number") return String(v);
    return typeof v === "string" ? v.trim().replace(/\s+/g, " ").toLowerCase() : v === undefined ? "" : JSON.stringify(v);
  };
  return norm(a) === norm(b);
}

/** True when the answer still holds the value we filled in, unchanged by the supplier. */
export function stillOurs(answers: Answers, key: string): boolean {
  const source = sourcesOf(answers)[key];
  return source !== undefined && sameAnswer(answers[key], source.value);
}

/** Marks answers that came from the invitation, so a document may later replace them. */
export function fromInvitation(values: Record<string, string>): Record<string, unknown> {
  const filled: Record<string, string> = {};
  const sources: Sources = {};
  for (const [key, value] of Object.entries(values)) {
    if (value.trim() === "") continue;
    filled[key] = value;
    sources[key] = { from: "invitation", value };
  }
  return { ...filled, [SOURCES_KEY]: sources };
}

/** "None at the moment" plus a certificate found makes no sense; the found ones replace it. */
function merged(current: unknown, found: string[], none: string | undefined): string[] {
  const list = Array.isArray(current) ? current.filter((x): x is string => typeof x === "string") : [];
  const kept = list.filter((x) => x !== none);
  return [...kept, ...found.filter((f) => !kept.includes(f))];
}

export interface Applied {
  /** Answers to save (including `_sources` and `_suggestions`). */
  updates: Record<string, unknown>;
  filled: string[];
  suggested: string[];
}

/**
 * Applies document values to the answers. `noneOption` is the "None at the
 * moment" choice of list questions, which a found certificate replaces.
 * Several values for one key: the first one wins; the rest are dropped
 * (they come from other files saying the same or less).
 */
export function applyProposals(answers: Answers, proposals: readonly Proposal[], noneOption?: string): Applied {
  const sources = sourcesOf(answers);
  const suggestions = suggestionsOf(answers);
  const updates: Record<string, unknown> = {};
  const filled: string[] = [];
  const suggested: string[] = [];
  const seen = new Set<string>();

  for (const p of proposals) {
    if (seen.has(p.key) || p.key.startsWith("_")) continue;
    seen.add(p.key);
    const current = answers[p.key];
    const ours = stillOurs(answers, p.key);
    const source: FieldSource = { from: "document", value: p.value, documentId: p.documentId, documentName: p.documentName, quote: p.quote };

    if (Array.isArray(p.value)) {
      const next = merged(current, p.value, noneOption);
      if (isEmpty(current) || ours) {
        const found = p.parts ?? [{ documentId: p.documentId, documentName: p.documentName, values: p.value }];
        const before = sources[p.key];
        const prior = ours && before?.from === "document" ? (before.parts ?? []) : [];
        const parts = [...prior.filter((o) => !found.some((f) => f.documentId === o.documentId)), ...found];
        const already = before?.from === "document" && sameAnswer(next, current);
        sources[p.key] = { ...source, value: next, parts };
        if (already) continue;
        updates[p.key] = next;
        filled.push(p.key);
      } else if (!sameAnswer(next, current)) {
        suggestions.push({ ...p, value: next });
        suggested.push(p.key);
      }
      continue;
    }

    if (isEmpty(current) || ours) {
      if (sameAnswer(current, p.value) && sources[p.key]?.from === "document") {
        // Same answer: now marked as from this file (the earlier one may be gone).
        sources[p.key] = source;
        continue;
      }
      updates[p.key] = p.value;
      sources[p.key] = source;
      filled.push(p.key);
    } else if (!sameAnswer(current, p.value)) {
      suggestions.push(p);
      suggested.push(p.key);
    }
  }

  // One open suggestion per question: the newest.
  const latest = new Map<string, Proposal>();
  for (const s of suggestions) latest.set(s.key, s);
  for (const key of filled) latest.delete(key);
  return {
    updates: { ...updates, [SOURCES_KEY]: sources, [SUGGESTIONS_KEY]: [...latest.values()] },
    filled,
    suggested,
  };
}

/** The supplier uses a suggestion: its value is filled and marked as from the document. */
export function acceptSuggestion(answers: Answers, key: string): Record<string, unknown> {
  const suggestion = suggestionsOf(answers).find((s) => s.key === key);
  if (!suggestion) return {};
  const sources = sourcesOf(answers);
  sources[key] = { from: "document", value: suggestion.value, documentId: suggestion.documentId, documentName: suggestion.documentName, quote: suggestion.quote };
  return {
    [key]: suggestion.value,
    [SOURCES_KEY]: sources,
    [SUGGESTIONS_KEY]: suggestionsOf(answers).filter((s) => s.key !== key),
  };
}

export interface Forgotten {
  updates: Record<string, unknown>;
  /** Questions whose answer this file had filled and the supplier hadn't changed: cleared. */
  cleared: string[];
}

/**
 * A file is removed: the answers it filled that the supplier hasn't changed
 * go with it (in a list, only what no other file also found); answers the
 * supplier changed stay, without the "filled in from" mark. Its suggestions go.
 */
export function forgetDocument(answers: Answers, documentId: string): Forgotten {
  const sources = sourcesOf(answers);
  const updates: Record<string, unknown> = {};
  const cleared: string[] = [];
  const dropped = new Set<string>();

  for (const [key, source] of Object.entries(sources)) {
    if (source.from !== "document") continue;
    const parts = source.parts ?? [];
    const mine = parts.find((x) => x.documentId === documentId);
    const fromThis = source.documentId === documentId || mine !== undefined;
    if (!fromThis) continue;
    const ours = stillOurs(answers, key);

    if (Array.isArray(answers[key]) && parts.length > 0) {
      const others = parts.filter((x) => x.documentId !== documentId);
      if (!ours) {
        if (others.length === 0) dropped.add(key);
        else sources[key] = { ...source, parts: others };
        continue;
      }
      const elsewhere = new Set(others.flatMap((x) => x.values));
      const onlyHere = new Set((mine?.values ?? []).filter((v) => !elsewhere.has(v)));
      const current = isStringList(answers[key]) ? answers[key] : [];
      const kept = current.filter((v) => !onlyHere.has(v));
      const first = others[0];
      if (kept.length === 0 || !first) {
        updates[key] = [];
        dropped.add(key);
      } else {
        updates[key] = kept;
        sources[key] = { ...source, value: kept, documentId: first.documentId, documentName: first.documentName, parts: others };
      }
      cleared.push(key);
      continue;
    }

    if (ours) {
      updates[key] = Array.isArray(answers[key]) ? [] : "";
      cleared.push(key);
    }
    dropped.add(key);
  }

  return {
    updates: {
      ...updates,
      [SOURCES_KEY]: Object.fromEntries(Object.entries(sources).filter(([key]) => !dropped.has(key))),
      [SUGGESTIONS_KEY]: suggestionsOf(answers).filter((x) => x.documentId !== documentId && !(x.parts ?? []).some((y) => y.documentId === documentId)),
      [READ_KEY]: readDocumentIds(answers).filter((id) => id !== documentId),
    },
    cleared,
  };
}

export function readDocumentIds(answers: Answers): string[] {
  const raw = answers[READ_KEY];
  return isStringList(raw) ? raw : [];
}

/** The supplier keeps their own answer: the suggestion goes. */
export function dismissSuggestion(answers: Answers, key: string): Record<string, unknown> {
  return { [SUGGESTIONS_KEY]: suggestionsOf(answers).filter((s) => s.key !== key) };
}

/** The document a still-unchanged answer came from, for the "please check" note. */
export function documentSource(answers: Answers, key: string): DocumentSource | null {
  const source = sourcesOf(answers)[key];
  return source?.from === "document" && sameAnswer(answers[key], source.value) ? source : null;
}
