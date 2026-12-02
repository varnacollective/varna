/**
 * Company names compared loosely, for the "same name, different email"
 * warning: case, punctuation and legal endings (Pvt Ltd, LLP…) are ignored.
 * Only a warning: a person decides whether it's the same supplier.
 */

const LEGAL_WORDS = new Set(["m", "s", "ms", "the", "pvt", "private", "ltd", "limited", "llp", "inc", "co", "corp", "opc"]);

export function nameKey(name: string | null | undefined): string {
  if (!name) return "";
  return name
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .split(" ")
    .filter((word) => word && !LEGAL_WORDS.has(word))
    .join(" ");
}

/** An email compared the way the database compares it. */
export function emailKey(email: string | null | undefined): string {
  return email?.trim().toLowerCase() ?? "";
}

/** A pattern for Postgres ilike that matches this text exactly (no wildcards). */
export function exactPattern(text: string): string {
  return text.replace(/[\\%_]/g, (c) => `\\${c}`);
}
