import { describe, expect, it } from "vitest";
import { PRODUCT_FIELDS, emptyProduct, productProblems, productsOf, readProductSheet, templateRows } from "@/lib/assessment/products";

/** The headings of Varna's own product line sheet (made-up rows below them). */
const VARNA_HEADINGS = [
  "S.NO", "Product Name * (Full name of your product)", "Product Category * (Select from dropdown)",
  "Product Description * (2–3 sentences: what it is, material, what makes it special)", "Unit of Measure * (Select from dropdown)",
  "Weight(Kg)/Unit", "Hero Product? (Select Yes for your best-known product — one only)",
  " Ingredients/Materials list (full list of names eg- water, oil, aloe vera)", "Composition % (matching % for each ingredient in the same order)",
  "Monthly Units Produced (how many units/month)", "Monthly Electricity Used (kWh) (check your electricity bill)",
  "Monthly Water used for this product (Litres)", "% Sustainable Material Content * (% natural/recycled/organic by weight)",
  "Packaging Type * (Select from dropdown)", "Packaging Weight (g)", "What Happens After Use? * (composted? recycled? landfill?)",
  "Product Certifications (FSSAI / BIS / OEKO-TEX or write None)", "Do You Have Carbon Data for This Product? (Select from dropdown)",
  "Carbon Footprint Per Unit (if known — e.g. 0.46 kg CO2e per pouch)", "Notes (anything else Varna should know)",
];

describe("product sheet", () => {
  it("reads Varna's sheet by its headings, skipping the title rows, the placeholder row and the hidden scoring sheet", () => {
    const result = readProductSheet([
      { name: "INSTRUCTIONS", rows: [["Column", "What to Write", "Example"], ["B — Product Name", "The full name", "Pouch"]] },
      {
        name: "PRODUCT LINE SHEET",
        rows: [
          ["VARNA COLLECTIVE — PRODUCT INFORMATION SHEET"],
          ["SECTION A — PRODUCT IDENTITY", null, null, null, null, null, null, "SECTION B"],
          VARNA_HEADINGS,
          [1, null, null, null, "Unit of Measure *(Select from dropdown)"],
          [2, "  Block-printed pouch ", "Packaging", "Cotton pouch.", "Piece", 0.05, "Yes", "cotton, indigo", "90%, 10%", 500, 75, 500, 85, "Cloth or jute", 32, "Compostable", "None", "No", null, null],
          [],
        ],
      },
      { name: "VARNA ASSESSOR — INTERNAL", rows: [["SKU ID", "Product Name (auto-ref)", "Category"], ["ENT-001", "Should not be read", "x"]] },
    ]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.skipped).toBe(1);
    expect(result.products).toHaveLength(1);
    expect(result.products[0]).toMatchObject({
      name: "Block-printed pouch",
      unit: "Piece",
      weight_kg: "0.05",
      hero: "Yes",
      materials: "cotton, indigo",
      monthly_units: "500",
      sustainable_pct: "85",
      packaging_grams: "32",
      carbon_per_unit: "",
    });
  });

  it("reads our own template back", () => {
    const [title, headings] = templateRows();
    const result = readProductSheet([{ name: "Products", rows: [title ?? [], headings ?? [], ["Tray", "Bathroom Amenities", "Bagasse tray."]] }]);
    expect(result.ok && result.products[0]?.name).toBe("Tray");
  });

  it("refuses a sheet that isn't the product sheet, or has no products", () => {
    expect(readProductSheet([{ name: "Sheet1", rows: [["Name", "Email"], ["A", "a@example.com"]] }])).toMatchObject({ ok: false });
    expect(readProductSheet([{ name: "P", rows: [VARNA_HEADINGS] }])).toMatchObject({ ok: false });
  });

  it("every field has a distinct heading match", () => {
    const matches = PRODUCT_FIELDS.map((f) => f.match);
    expect(new Set(matches).size).toBe(matches.length);
  });
});

describe("products", () => {
  it("lists what's missing or out of range", () => {
    const problems = productProblems({ ...emptyProduct(), name: "Pouch", sustainable_pct: "120", weight_kg: "heavy" });
    expect(problems).toContain("Category is missing.");
    expect(problems).toContain("Weight per unit (kg) should be a number.");
    expect(problems.some((p) => p.startsWith("Natural, recycled or organic material (%) should be between 0 and 100"))).toBe(true);
  });

  it("keeps only product rows from whatever was saved", () => {
    expect(productsOf("x")).toEqual([]);
    expect(productsOf([null, { name: "Pouch", monthly_units: 5, bad: true }])).toEqual([{ ...emptyProduct(), name: "Pouch", monthly_units: "5" }]);
  });
});
