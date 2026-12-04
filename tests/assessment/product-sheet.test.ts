import { describe, expect, it } from "vitest";
import { MAX_PRODUCTS, emptyProduct, productsOf, type Product } from "@/lib/assessment/products";
import {
  PRODUCTS_KEY,
  forgetSheet,
  hasData,
  mergeSheet,
  productSourcesOf,
  removeProduct,
  sheetMessage,
  sheetRemovalWarning,
} from "@/lib/assessment/product-sheet";
import type { Answers } from "@/lib/assessment/questions";

/** A made-up product. */
function product(name: string, more: Partial<Product> = {}): Product {
  return { ...emptyProduct(), name, category: "Textiles & Linen", description: `${name}, hand made.`, ...more };
}

const SHEET_A = { id: "doc-a", name: "products.xlsx" };
const SHEET_B = { id: "doc-b", name: "products v2.xlsx" };

function apply(answers: Answers, updates: Record<string, unknown>): Answers {
  return { ...answers, ...updates };
}

function names(answers: Answers): string[] {
  return productsOf(answers[PRODUCTS_KEY]).map((p) => p.name);
}

describe("uploading a product sheet", () => {
  it("adds every row of a first sheet and remembers the sheet", () => {
    const merge = mergeSheet({}, [product("Scarf"), product("Pouch")], SHEET_A);
    expect(merge).toMatchObject({ added: 2, updated: 0, changed: true, keptYours: [], missing: [] });
    const answers = apply({}, merge.updates);
    expect(names(answers)).toEqual(["Scarf", "Pouch"]);
    expect(productSourcesOf(answers).scarf?.documentId).toBe("doc-a");
  });

  it("the same sheet again changes nothing, so it isn't kept twice", () => {
    const rows = [product("Scarf"), product("Pouch")];
    const answers = apply({}, mergeSheet({}, rows, SHEET_A).updates);
    const again = mergeSheet(answers, rows, SHEET_B);
    expect(again).toMatchObject({ added: 0, updated: 0, unchanged: 2, changed: false });
    expect(sheetMessage(again, 0)).toBe("These 2 products are already in your list.");
  });

  it("matches names ignoring case and spacing", () => {
    const answers = apply({}, mergeSheet({}, [product("Silk Scarf")], SHEET_A).updates);
    const again = mergeSheet(answers, [product("  silk   scarf ", { description: "Silk Scarf, hand made." })], SHEET_B);
    expect(again.added).toBe(0);
  });

  it("a newer sheet updates the products the supplier hasn't changed", () => {
    const answers = apply({}, mergeSheet({}, [product("Scarf", { monthly_units: "100" })], SHEET_A).updates);
    const merge = mergeSheet(answers, [product("Scarf", { monthly_units: "250" })], SHEET_B);
    expect(merge).toMatchObject({ updated: 1, changed: true });
    const next = apply(answers, merge.updates);
    expect(productsOf(next[PRODUCTS_KEY])[0]?.monthly_units).toBe("250");
    expect(productSourcesOf(next).scarf?.documentId).toBe("doc-b");
  });

  it("never replaces a product the supplier edited", () => {
    let answers = apply({}, mergeSheet({}, [product("Scarf", { monthly_units: "100" })], SHEET_A).updates);
    answers = apply(answers, { [PRODUCTS_KEY]: [product("Scarf", { monthly_units: "120" })] });
    const merge = mergeSheet(answers, [product("Scarf", { monthly_units: "250" })], SHEET_B);
    expect(merge).toMatchObject({ updated: 0, keptYours: ["Scarf"], changed: false });
    expect(productsOf(apply(answers, merge.updates)[PRODUCTS_KEY])[0]?.monthly_units).toBe("120");
  });

  it("never replaces or doubles a product typed in by hand", () => {
    const answers: Answers = { [PRODUCTS_KEY]: [product("Scarf", { monthly_units: "5" })] };
    const merge = mergeSheet(answers, [product("Scarf"), product("Pouch")], SHEET_A);
    expect(merge).toMatchObject({ added: 1, keptYours: ["Scarf"] });
    const next = apply(answers, merge.updates);
    expect(names(next)).toEqual(["Scarf", "Pouch"]);
    expect(productSourcesOf(next).scarf).toBeUndefined();
  });

  it("keeps products missing from a newer version of the sheet, and says so", () => {
    const answers = apply({}, mergeSheet({}, [product("Scarf"), product("Pouch")], SHEET_A).updates);
    const merge = mergeSheet(answers, [product("Scarf", { monthly_units: "9" })], SHEET_B);
    expect(merge.missing).toEqual(["Pouch"]);
    expect(names(apply(answers, merge.updates))).toEqual(["Scarf", "Pouch"]);
    expect(sheetMessage(merge, 0)).toContain("Not in this sheet, still in your list: Pouch.");
  });

  it("a different sheet with other products adds them and reports nothing missing", () => {
    const answers = apply({}, mergeSheet({}, [product("Scarf")], SHEET_A).updates);
    const merge = mergeSheet(answers, [product("Candle")], SHEET_B);
    expect(merge).toMatchObject({ added: 1, missing: [] });
    expect(names(apply(answers, merge.updates))).toEqual(["Scarf", "Candle"]);
  });

  it("uses the first of repeated names in one sheet", () => {
    const merge = mergeSheet({}, [product("Scarf", { unit: "Piece" }), product("scarf", { unit: "Set" })], SHEET_A);
    expect(merge).toMatchObject({ added: 1, repeated: 1 });
    expect(productsOf(merge.updates[PRODUCTS_KEY])[0]?.unit).toBe("Piece");
  });

  it("stops at the product limit and counts what didn't fit", () => {
    const full: Answers = { [PRODUCTS_KEY]: Array.from({ length: MAX_PRODUCTS }, (_, i) => product(`P${String(i)}`)) };
    const merge = mergeSheet(full, [product("One more")], SHEET_A);
    expect(merge).toMatchObject({ added: 0, overLimit: 1, changed: false });
  });

  it("without a kept file, what the sheet gives is the supplier's own", () => {
    const answers = apply({}, mergeSheet({}, [product("Scarf")], SHEET_A).updates);
    const merge = mergeSheet(answers, [product("Scarf", { unit: "Set" }), product("Pouch")], null);
    const next = apply(answers, merge.updates);
    expect(names(next)).toEqual(["Scarf", "Pouch"]);
    expect(productSourcesOf(next)).toEqual({});
  });
});

describe("removing a product sheet", () => {
  it("removes the products it added that the supplier hasn't changed; changed ones stay", () => {
    let answers = apply({}, mergeSheet({}, [product("Scarf"), product("Pouch"), product("Candle")], SHEET_A).updates);
    answers = apply(answers, { [PRODUCTS_KEY]: productsOf(answers[PRODUCTS_KEY]).map((p) => (p.name === "Pouch" ? { ...p, unit: "Set" } : p)) });
    const removal = forgetSheet(answers, "doc-a");
    expect(removal).toMatchObject({ removed: 2, kept: 1 });
    const next = apply(answers, removal.updates);
    expect(names(next)).toEqual(["Pouch"]);
    expect(productSourcesOf(next)).toEqual({});
    expect(sheetRemovalWarning(removal)).toBe("The 2 products it added will be removed too. 1 you changed stays.");
  });

  it("leaves products typed in by hand and those of other sheets", () => {
    let answers: Answers = { [PRODUCTS_KEY]: [product("Typed")] };
    answers = apply(answers, mergeSheet(answers, [product("Scarf")], SHEET_A).updates);
    answers = apply(answers, mergeSheet(answers, [product("Candle")], SHEET_B).updates);
    expect(names(apply(answers, forgetSheet(answers, "doc-a").updates))).toEqual(["Typed", "Candle"]);
  });

  it("an older sheet whose products a newer one took over removes nothing", () => {
    let answers = apply({}, mergeSheet({}, [product("Scarf")], SHEET_A).updates);
    answers = apply(answers, mergeSheet(answers, [product("Scarf", { unit: "Set" })], SHEET_B).updates);
    const removal = forgetSheet(answers, "doc-a");
    expect(removal).toMatchObject({ removed: 0, kept: 0 });
    expect(sheetRemovalWarning(removal)).toBeNull();
  });
});

describe("removing one product", () => {
  it("drops the product and its sheet mark", () => {
    const answers = apply({}, mergeSheet({}, [product("Scarf"), product("Pouch")], SHEET_A).updates);
    const next = apply(answers, removeProduct(answers, 0));
    expect(names(next)).toEqual(["Pouch"]);
    expect(Object.keys(productSourcesOf(next))).toEqual(["pouch"]);
  });

  it("knows when a product has nothing in it, so it can go without asking", () => {
    expect(hasData(emptyProduct())).toBe(false);
    expect(hasData({ ...emptyProduct(), notes: "x" })).toBe(true);
  });
});
