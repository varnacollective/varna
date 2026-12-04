/**
 * Products that came from an uploaded product sheet, and what happens when a
 * sheet is uploaded again or removed. Same rule as answers read from
 * documents: what the supplier typed or changed is theirs and never replaced
 * or removed by a sheet.
 *
 * Each product from a sheet is remembered (`_product_sources`, saved with the
 * answers) by its name, with the sheet it came from and the values the sheet
 * gave. A product still equal to those values is "from the sheet"; once the
 * supplier edits it, it's theirs.
 */
import type { Answers } from "./questions";
import { MAX_PRODUCTS, PRODUCT_KEYS, productsOf, type Product } from "./products";

export const PRODUCTS_KEY = "q2_products";
export const PRODUCT_SOURCES_KEY = "_product_sources";

export interface ProductSource {
  documentId: string;
  documentName: string;
  /** The product as the sheet gave it. */
  values: Product;
}

/** Keyed by the product's name, as `nameKey` gives it. */
export type ProductSources = Record<string, ProductSource>;

/** A product's name for matching: case and spacing ignored. */
export function nameKey(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLowerCase();
}

export function sameProduct(a: Product, b: Product): boolean {
  return PRODUCT_KEYS.every((k) => a[k].trim() === b[k].trim());
}

/** True when the product has anything filled in. */
export function hasData(product: Product): boolean {
  return PRODUCT_KEYS.some((k) => product[k].trim() !== "");
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

export function productSourcesOf(answers: Answers): ProductSources {
  const raw = answers[PRODUCT_SOURCES_KEY];
  if (!isRecord(raw)) return {};
  const sources: ProductSources = {};
  for (const [key, s] of Object.entries(raw)) {
    if (!isRecord(s) || typeof s.documentId !== "string" || typeof s.documentName !== "string") continue;
    const [values] = productsOf([s.values]);
    if (values) sources[key] = { documentId: s.documentId, documentName: s.documentName, values };
  }
  return sources;
}

/** True when the product is still exactly as a sheet gave it. */
function fromSheet(product: Product, sources: ProductSources): ProductSource | null {
  const source = sources[nameKey(product.name)];
  return source && sameProduct(product, source.values) ? source : null;
}

export interface SheetMerge {
  /** Answers to save: the products and their sources. */
  updates: Record<string, unknown>;
  added: number;
  updated: number;
  /** Already in the list exactly as in the sheet. */
  unchanged: number;
  /** Names the supplier typed or changed: kept as they are, not taken from the sheet. */
  keptYours: string[];
  /** Products from an earlier sheet that aren't in this one (they stay). */
  missing: string[];
  /** Rows that didn't fit under the product limit. */
  overLimit: number;
  /** Rows whose name repeats an earlier row of the same sheet (the first one counts). */
  repeated: number;
  /** True when the list changes, so the sheet is worth keeping as their file. */
  changed: boolean;
}

/**
 * Merges a sheet's rows into the products. Matched by name:
 * - a new name is added (up to the limit);
 * - a product still as an earlier sheet gave it is updated from this sheet;
 * - a product the supplier typed or changed is kept, and listed in `keptYours`;
 * - a product already exactly as in the sheet stays (counted in `unchanged`).
 * Products of earlier sheets missing from this one stay; they're listed in
 * `missing` when this sheet updates any of the same products (a new version
 * of the same sheet), not when it's a different sheet.
 * `doc` null: the sheet isn't kept as a file, so what it gives becomes the
 * supplier's own (nothing to remove it with later).
 */
export function mergeSheet(answers: Answers, rows: readonly Product[], doc: { id: string; name: string } | null): SheetMerge {
  const products = productsOf(answers[PRODUCTS_KEY]);
  const sources = productSourcesOf(answers);
  const byName = new Map<string, number>();
  products.forEach((p, i) => {
    const key = nameKey(p.name);
    if (key && !byName.has(key)) byName.set(key, i);
  });

  const unmarked = new Set<string>();
  const mark = (key: string, values: Product) => {
    if (doc) sources[key] = { documentId: doc.id, documentName: doc.name, values };
    else unmarked.add(key);
  };
  const seen = new Set<string>();
  const result = { added: 0, updated: 0, unchanged: 0, keptYours: [] as string[], overLimit: 0, repeated: 0 };
  let overlap = false;

  for (const row of rows) {
    const key = nameKey(row.name);
    if (!key) continue;
    if (seen.has(key)) {
      result.repeated += 1;
      continue;
    }
    seen.add(key);
    const index = byName.get(key);
    const current = index === undefined ? undefined : products[index];

    if (index === undefined || !current) {
      if (products.length >= MAX_PRODUCTS) {
        result.overLimit += 1;
        continue;
      }
      byName.set(key, products.length);
      products.push(row);
      mark(key, row);
      result.added += 1;
      continue;
    }

    const earlier = fromSheet(current, sources);
    if (earlier) overlap = true;
    if (sameProduct(current, row)) {
      // Already as the sheet says; the newest sheet now holds it, if a sheet did.
      if (earlier) mark(key, row);
      result.unchanged += 1;
    } else if (earlier) {
      products[index] = row;
      mark(key, row);
      result.updated += 1;
    } else {
      result.keptYours.push(current.name.trim());
    }
  }

  const missing = overlap
    ? products.filter((p) => !seen.has(nameKey(p.name)) && fromSheet(p, sources) !== null).map((p) => p.name.trim())
    : [];

  return {
    ...result,
    missing,
    changed: result.added + result.updated > 0,
    updates: {
      [PRODUCTS_KEY]: products,
      [PRODUCT_SOURCES_KEY]: tidy(products, Object.fromEntries(Object.entries(sources).filter(([key]) => !unmarked.has(key)))),
    },
  };
}

/** Only sources of products still in the list. */
function tidy(products: readonly Product[], sources: ProductSources): ProductSources {
  const names = new Set(products.map((p) => nameKey(p.name)));
  return Object.fromEntries(Object.entries(sources).filter(([key]) => names.has(key)));
}

export interface SheetRemoval {
  updates: Record<string, unknown>;
  /** Products removed with the sheet (still as it gave them). */
  removed: number;
  /** Products from the sheet the supplier changed: they stay. */
  kept: number;
}

/** A sheet is removed: the products it added go with it, unless the supplier changed them. */
export function forgetSheet(answers: Answers, documentId: string): SheetRemoval {
  const products = productsOf(answers[PRODUCTS_KEY]);
  const sources = productSourcesOf(answers);
  let removed = 0;
  let kept = 0;
  const remaining = products.filter((p) => {
    const source = sources[nameKey(p.name)];
    if (source?.documentId !== documentId) return true;
    if (sameProduct(p, source.values)) {
      removed += 1;
      return false;
    }
    kept += 1;
    return true;
  });
  const left = Object.fromEntries(Object.entries(sources).filter(([, s]) => s.documentId !== documentId));
  return {
    updates: { [PRODUCTS_KEY]: remaining, [PRODUCT_SOURCES_KEY]: tidy(remaining, left) },
    removed,
    kept,
  };
}

/** One product removed by the supplier (by its place in the list). */
export function removeProduct(answers: Answers, index: number): Record<string, unknown> {
  const products = productsOf(answers[PRODUCTS_KEY]).filter((_, i) => i !== index);
  return { [PRODUCTS_KEY]: products, [PRODUCT_SOURCES_KEY]: tidy(products, productSourcesOf(answers)) };
}

/** The supplier's message after a sheet is read, in plain sentences. */
export function sheetMessage(merge: SheetMerge, skipped: number): string {
  const n = (count: number, word: string) => `${String(count)} ${word}${count === 1 ? "" : "s"}`;
  const parts: string[] = [];
  if (!merge.changed) {
    parts.push(merge.unchanged > 0 ? `${merge.unchanged === 1 ? "This product is" : `These ${String(merge.unchanged)} products are`} already in your list.` : "Nothing new in this sheet.");
  } else {
    const done = [merge.added > 0 ? `added ${n(merge.added, "product")}` : "", merge.updated > 0 ? `updated ${n(merge.updated, "product")}` : ""].filter(Boolean);
    parts.push(`From the sheet: ${done.join(" and ")}. Please check each one.`);
  }
  if (merge.keptYours.length > 0) parts.push(`Kept your own version of ${merge.keptYours.join(", ")}.`);
  if (merge.missing.length > 0) parts.push(`Not in this sheet, still in your list: ${merge.missing.join(", ")}. Remove them if you no longer make them.`);
  if (merge.repeated > 0) parts.push(`${n(merge.repeated, "row")} repeated a product name; the first one was used.`);
  if (skipped > 0) parts.push(`${n(skipped, "row")} without a product name skipped.`);
  if (merge.overLimit > 0) parts.push(`${n(merge.overLimit, "product")} didn't fit: the limit is ${String(MAX_PRODUCTS)}.`);
  return parts.join(" ");
}

/** What removing a sheet does, for the confirmation. */
export function sheetRemovalWarning(removal: SheetRemoval): string | null {
  const n = (count: number) => (count === 1 ? "1 product" : `${String(count)} products`);
  if (removal.removed === 0 && removal.kept === 0) return null;
  if (removal.removed === 0) return `The ${n(removal.kept)} from it that you changed will stay.`;
  const base = `The ${n(removal.removed)} it added will be removed too.`;
  return removal.kept > 0 ? `${base} ${removal.kept === 1 ? "1 you changed stays" : `${String(removal.kept)} you changed stay`}.` : base;
}
