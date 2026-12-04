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

/** A value read from a document, already checked by code. */
export interface Proposal {
  key: string;
  value: string | string[];
  documentId: string;
  documentName: string;
  /** The words on the document the value was read from. */
  quote: string;
}

export type FieldSource =
  | { from: "invitation"; value: unknown }
  | { from: "document"; value: unknown; documentId: string; documentName: string; quote: string };

export type Sources = Record<string, FieldSource>;

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

export function sourcesOf(answers: Answers): Sources {
  const raw = answers[SOURCES_KEY];
  if (!isRecord(raw)) return {};
  const sources: Sources = {};
  for (const [key, s] of Object.entries(raw)) {
    if (!isRecord(s)) continue;
    if (s.from === "invitation") sources[key] = { from: "invitation", value: s.value };
    else if (s.from === "document" && typeof s.documentId === "string" && typeof s.documentName === "string" && typeof s.quote === "string") {
      sources[key] = { from: "document", value: s.value, documentId: s.documentId, documentName: s.documentName, quote: s.quote };
    }
  }
  return sources;
}

function isProposal(v: unknown): v is Proposal {
  if (!isRecord(v)) return false;
  const value = v.value;
  return (
    typeof v.key === "string" &&
    (typeof value === "string" || (Array.isArray(value) && value.every((x) => typeof x === "string"))) &&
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
        updates[p.key] = next;
        sources[p.key] = { ...source, value: next };
        filled.push(p.key);
      } else if (!sameAnswer(next, current)) {
        suggestions.push({ ...p, value: next });
        suggested.push(p.key);
      }
      continue;
    }

    if (isEmpty(current) || ours) {
      if (sameAnswer(current, p.value) && sources[p.key]?.from === "document") continue;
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

/** The supplier keeps their own answer: the suggestion goes. */
export function dismissSuggestion(answers: Answers, key: string): Record<string, unknown> {
  return { [SUGGESTIONS_KEY]: suggestionsOf(answers).filter((s) => s.key !== key) };
}

/** The document a still-unchanged answer came from, for the "please check" note. */
export function documentSource(answers: Answers, key: string): Extract<FieldSource, { from: "document" }> | null {
  const source = sourcesOf(answers)[key];
  return source?.from === "document" && sameAnswer(answers[key], source.value) ? source : null;
}
