/**
 * The product line sheet: one row per product. Suppliers type products in on
 * the form, or fill in the Excel sheet and upload it; both end up as the same
 * rows in the answer `q2_products`.
 *
 * Reading the sheet is plain code, not AI: it's our own template, found by
 * its column headings, so moved or extra columns don't matter. Values are
 * kept exactly as written (only trimmed).
 */

export const PRODUCT_KEYS = [
  "name",
  "category",
  "description",
  "unit",
  "weight_kg",
  "hero",
  "materials",
  "composition",
  "monthly_units",
  "monthly_kwh",
  "monthly_water_litres",
  "sustainable_pct",
  "packaging_type",
  "packaging_grams",
  "after_use",
  "certifications",
  "carbon_data",
  "carbon_per_unit",
  "notes",
] as const;

export type ProductKey = (typeof PRODUCT_KEYS)[number];
export type Product = Record<ProductKey, string>;

export interface ProductField {
  key: ProductKey;
  label: string;
  /** Column heading in the Excel sheet. */
  header: string;
  /** How a heading in an uploaded sheet starts (lower case). */
  match: string;
  kind: "text" | "textarea" | "number" | "suggest" | "hero";
  required?: boolean;
  hint?: string;
  placeholder?: string;
  /** For "suggest": picked from, or typed freely. */
  suggestions?: readonly string[];
  /** For "number": allowed range. */
  min?: number;
  max?: number;
}

/** Drafts until Varna sends its own lists; suppliers may always type their own. */
export const CATEGORY_SUGGESTIONS = [
  "Bathroom Amenities", "Spa & Wellness", "Disposables", "Textiles & Linen", "Food & Beverage",
  "Handicrafts & Decor", "Stationery", "Cleaning & Housekeeping", "Packaging", "Furniture & Furnishings",
] as const;
export const UNIT_SUGGESTIONS = ["Piece", "Set", "Pair", "Pack", "Box", "Kg", "Gram", "Litre", "Millilitre", "Metre"] as const;
export const PACKAGING_SUGGESTIONS = [
  "No packaging", "Recycled paper or cardboard", "New paper or cardboard", "Cloth or jute", "Glass", "Metal or tin",
  "Compostable or plant-based", "Recyclable plastic", "Single-use plastic", "Mixed materials",
] as const;
export const CARBON_DATA_SUGGESTIONS = [
  "Yes — calculated by a third party", "Yes — we calculated it ourselves", "No", "Not sure",
] as const;

export const PRODUCT_FIELDS: readonly ProductField[] = [
  { key: "name", label: "Product name", header: "Product Name *", match: "product name", kind: "text", required: true, placeholder: "e.g. Hand-block printed amenity pouch" },
  { key: "category", label: "Category", header: "Product Category *", match: "product category", kind: "suggest", required: true, suggestions: CATEGORY_SUGGESTIONS },
  {
    key: "description", label: "Description", header: "Product Description *", match: "product description", kind: "textarea", required: true,
    hint: "2 to 3 sentences: what it is, what it's made of, what makes it special.",
  },
  { key: "unit", label: "Unit", header: "Unit of Measure *", match: "unit of measure", kind: "suggest", required: true, suggestions: UNIT_SUGGESTIONS, hint: "How one unit is counted." },
  { key: "weight_kg", label: "Weight per unit (kg)", header: "Weight (kg) per Unit", match: "weight", kind: "number", min: 0, placeholder: "e.g. 1.1" },
  { key: "hero", label: "Your best-known product", header: "Hero Product? (Yes for one product only)", match: "hero product", kind: "hero" },
  { key: "materials", label: "Materials or ingredients", header: "Ingredients / Materials list", match: "ingredients", kind: "text", placeholder: "e.g. cotton, natural indigo" },
  { key: "composition", label: "Share of each, by weight (%)", header: "Composition %", match: "composition", kind: "text", hint: "In the same order as the materials.", placeholder: "e.g. 90%, 10%" },
  { key: "monthly_units", label: "Units made per month", header: "Monthly Units Produced", match: "monthly units", kind: "number", min: 0, placeholder: "e.g. 500" },
  { key: "monthly_kwh", label: "Electricity per month (kWh)", header: "Monthly Electricity Used (kWh)", match: "monthly electricity", kind: "text", hint: "For this product; a best guess from your bill.", placeholder: "e.g. 75" },
  { key: "monthly_water_litres", label: "Water per month (litres)", header: "Monthly Water Used (Litres)", match: "monthly water", kind: "text", hint: "For this product; a best guess.", placeholder: "e.g. 500" },
  {
    key: "sustainable_pct", label: "Natural, recycled or organic material (%)", header: "% Sustainable Material Content *", match: "% sustainable", kind: "number",
    required: true, min: 0, max: 100, hint: "By weight.", placeholder: "e.g. 85",
  },
  { key: "packaging_type", label: "Packaging", header: "Packaging Type *", match: "packaging type", kind: "suggest", required: true, suggestions: PACKAGING_SUGGESTIONS },
  { key: "packaging_grams", label: "Packaging weight (g)", header: "Packaging Weight (g)", match: "packaging weight", kind: "number", min: 0, placeholder: "e.g. 32" },
  {
    key: "after_use", label: "What happens after use?", header: "What Happens After Use? *", match: "what happens after use", kind: "text", required: true,
    placeholder: "e.g. Compostable at home in 3 months",
  },
  { key: "certifications", label: "Product certifications", header: "Product Certifications", match: "product certifications", kind: "text", placeholder: "e.g. OEKO-TEX, FSSAI, or None" },
  { key: "carbon_data", label: "Do you know its carbon footprint?", header: "Do You Have Carbon Data for This Product?", match: "do you have carbon data", kind: "suggest", suggestions: CARBON_DATA_SUGGESTIONS },
  { key: "carbon_per_unit", label: "Carbon footprint per unit", header: "Carbon Footprint Per Unit", match: "carbon footprint per unit", kind: "text", placeholder: "e.g. 0.46 kg CO2e per pouch" },
  { key: "notes", label: "Notes", header: "Notes", match: "notes", kind: "textarea" },
];

export const MAX_PRODUCTS = 200;

export function emptyProduct(): Product {
  return Object.fromEntries(PRODUCT_KEYS.map((k) => [k, ""])) as Product;
}

/** Saved products, whatever was stored: anything that isn't a product row is dropped. */
export function productsOf(value: unknown): Product[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((row): row is Record<string, unknown> => typeof row === "object" && row !== null)
    .map((row) => {
      const product = emptyProduct();
      for (const key of PRODUCT_KEYS) {
        const v = row[key];
        if (typeof v === "string") product[key] = v;
        else if (typeof v === "number" && Number.isFinite(v)) product[key] = String(v);
      }
      return product;
    });
}

/** Problems with one product, in plain words; empty when it's complete. */
export function productProblems(product: Product): string[] {
  const problems: string[] = [];
  for (const field of PRODUCT_FIELDS) {
    const value = product[field.key].trim();
    if (field.required && value === "") {
      problems.push(`${field.label} is missing.`);
      continue;
    }
    if (field.kind === "number" && value !== "") {
      const n = Number(value.replace(/%$/, ""));
      if (!Number.isFinite(n)) problems.push(`${field.label} should be a number.`);
      else if ((field.min !== undefined && n < field.min) || (field.max !== undefined && n > field.max)) {
        problems.push(`${field.label} should be between ${String(field.min ?? 0)} and ${String(field.max ?? "any")}.`);
      }
    }
  }
  return problems;
}

/** Done when there's at least one product and every product is complete. */
export function productsComplete(value: unknown): boolean {
  const products = productsOf(value);
  return products.length > 0 && products.every((p) => productProblems(p).length === 0);
}

// ---- the Excel sheet ---------------------------------------------------------------

export type Cell = string | number | boolean | null | undefined;

export interface SheetRows {
  name: string;
  rows: readonly (readonly Cell[])[];
}

export type SheetResult =
  | { ok: true; products: Product[]; skipped: number }
  | { ok: false; error: string };

function heading(cell: Cell): string {
  return typeof cell === "string" ? cell.trim().toLowerCase().replace(/\s+/g, " ") : "";
}

function cellText(cell: Cell): string {
  if (cell === null || cell === undefined) return "";
  if (typeof cell === "boolean") return cell ? "Yes" : "No";
  return String(cell).trim();
}

/** Columns of each field in a heading row, or null if it isn't the product heading row. */
function columnsOf(row: readonly Cell[]): Map<ProductKey, number> | null {
  const columns = new Map<ProductKey, number>();
  row.forEach((cell, index) => {
    const h = heading(cell);
    if (!h) return;
    // The longest matching start wins ("product name" vs. "product name (auto-ref)" both start the same,
    // but "product category" must not be taken for "product").
    const field = PRODUCT_FIELDS.filter((f) => h.startsWith(f.match)).sort((a, b) => b.match.length - a.match.length)[0];
    if (field && !columns.has(field.key)) columns.set(field.key, index);
  });
  const required: ProductKey[] = ["name", "category", "description"];
  return required.every((k) => columns.has(k)) ? columns : null;
}

/**
 * Reads products from the sheets of an uploaded workbook: the first sheet
 * whose heading row has product name, category and description columns.
 * A row counts when it has a product name; others are skipped and counted.
 */
export function readProductSheet(sheets: readonly SheetRows[]): SheetResult {
  for (const sheet of sheets) {
    const headerIndex = sheet.rows.findIndex((row) => columnsOf(row) !== null);
    if (headerIndex < 0) continue;
    const columns = columnsOf(sheet.rows[headerIndex] ?? []);
    if (!columns) continue;

    const products: Product[] = [];
    let skipped = 0;
    for (const row of sheet.rows.slice(headerIndex + 1)) {
      const product = emptyProduct();
      for (const [key, index] of columns) product[key] = cellText(row[index]);
      if (product.name === "") {
        if (row.some((c) => cellText(c) !== "")) skipped += 1;
        continue;
      }
      products.push(product);
    }
    if (products.length === 0) return { ok: false, error: "The sheet has no products. Fill in at least the product name, one row per product." };
    if (products.length > MAX_PRODUCTS) return { ok: false, error: `The sheet has ${String(products.length)} products; the limit is ${String(MAX_PRODUCTS)}.` };
    return { ok: true, products, skipped };
  }
  return { ok: false, error: "This doesn't look like the Varna product sheet: no columns named Product Name, Product Category and Product Description." };
}

/** Rows of the blank template to download: a title, the headings, one empty row. */
export function templateRows(): string[][] {
  return [
    ["VARNA PRODUCT SHEET: one row per product. Columns marked * are required."],
    PRODUCT_FIELDS.map((f) => f.header),
  ];
}
