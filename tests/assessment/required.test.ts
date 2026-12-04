import { describe, expect, it } from "vitest";
import { REQUIREMENTS, isFilled, missingRequired, progressByStep, type Answers } from "@/lib/assessment/required";
import { GST_REF, UDYAM_REF } from "@/lib/assessment/documents";
import { GST_YES, UDYAM_YES, CRAFT_OPTION, SECTIONS } from "@/lib/assessment/questions";
import { emptyProduct } from "@/lib/assessment/products";
import { DOCUMENTS_STEP, stepOfSection } from "@/lib/assessment/steps";

const product = { ...emptyProduct(), name: "Pouch", category: "Packaging", description: "A cotton pouch.", unit: "Piece", sustainable_pct: "85", packaging_type: "No packaging", after_use: "Compostable" };

/** Every required answer filled, for a non-craft supplier not registered for GST or Udyam. */
function complete(): Record<string, unknown> {
  const answers: Record<string, unknown> = {};
  // Follow-up questions and the craft section start unanswered.
  for (const section of SECTIONS) for (const q of section.questions) if (q.required && !q.showIf && !section.showIf) answers[q.key] = "Answered";
  return {
    ...answers,
    q1_10_description: ["Sustainable materials: our products are made from natural, recycled, or plant-based materials"],
    q1_15_workers_count: "12",
    q4_1_women_workers_count: "0",
    q5_1_gst_registered: "No: our turnover is below the GST limit",
    q5_2_udyam_registered: "No: not registered yet",
    q3_3_uses_chemicals: "No",
    q3_6_environmental_certs: ["None at the moment"],
    q4_7_social_certs: ["None at the moment"],
    q7_6_sdgs: ["SDG 5 Gender Equality"],
    q2_products: [product],
    q5_5_top_suppliers: [{ name: "Cotton mill", location: "Erode", supplies: "Yarn", isSelfSourced: false }],
  };
}

const refs = (answers: Answers, docs: { question_ref: string }[] = []) => missingRequired(answers, docs).map((r) => r.ref);

describe("required questions", () => {
  it("nothing is missing when every required answer is given", () => {
    expect(refs(complete())).toEqual([]);
  });

  it("every requirement has a unique number and label", () => {
    const ids = REQUIREMENTS.map((r) => `${r.ref} ${r.label}`);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("every question number and answer key is used once", () => {
    const questions = SECTIONS.flatMap((s) => s.questions);
    expect(new Set(questions.map((q) => q.ref)).size).toBe(questions.length);
    expect(new Set(questions.map((q) => q.key)).size).toBe(questions.length);
  });

  it("an empty form is missing every question that always applies, and no follow-ups", () => {
    const missing = refs({});
    expect(missing).toContain("1.1");
    expect(missing).toContain("2.1");
    expect(missing).toContain("5.3");
    expect(missing).not.toContain("1.8a"); // GSTIN only when registered
    expect(missing).not.toContain("3.6b"); // only when they use chemicals
    expect(missing).not.toContain("6.11"); // only for craft businesses
    expect(missing).not.toContain("Documents"); // certificates only when registered
  });

  it("counts 0 as an answer, but not blanks", () => {
    expect(isFilled(0)).toBe(true);
    expect(isFilled("   ")).toBe(false);
    expect(isFilled([])).toBe(false);
    expect(refs({ ...complete(), q1_16_founding_story: "  " })).toEqual(["1.16"]);
  });

  it("asks GST and Udyam numbers and certificates only from registered businesses", () => {
    const answers = { ...complete(), q5_1_gst_registered: GST_YES, q5_2_udyam_registered: UDYAM_YES };
    expect(missingRequired(answers, []).map((r) => r.label)).toEqual([
      "GST registration certificate",
      "Udyam (MSME) certificate",
      "GSTIN",
      "Udyam registration number",
    ]);
    const done = { ...answers, q1_9_gstin: "08AABCA1234B1Z5", q1_8_udyam: "UDYAM-RJ-14-0012345" };
    expect(refs(done, [{ question_ref: GST_REF }, { question_ref: UDYAM_REF }])).toEqual([]);
  });

  it("asks how chemicals are handled only when they use chemicals", () => {
    expect(refs({ ...complete(), q3_3_uses_chemicals: "Yes" })).toEqual(["3.6b"]);
  });

  it("asks the craft story only from craft businesses", () => {
    expect(refs({ ...complete(), q1_10_description: [CRAFT_OPTION] })).toEqual(["6.11"]);
  });

  it("needs the text for an \"Other\" certification", () => {
    const answers = { ...complete(), q3_6_environmental_certs: ["Other"] };
    expect(refs(answers)).toEqual(["3.9"]);
    expect(refs({ ...answers, q3_6_certs_other: "Rainforest Alliance" })).toEqual([]);
  });

  it("needs at least one named raw material supplier", () => {
    expect(refs({ ...complete(), q5_5_top_suppliers: [{ name: "", location: "", supplies: "" }] })).toEqual(["5.3"]);
  });

  it("needs at least one product, and every product complete", () => {
    expect(refs({ ...complete(), q2_products: [] })).toEqual(["2.1"]);
    expect(refs({ ...complete(), q2_products: [product, { ...product, name: "Tray", after_use: "" }] })).toEqual(["2.1"]);
  });

  it("counts answered required questions per step", () => {
    const answers = { ...complete(), q2_products: [] };
    expect(progressByStep(answers, []).get(stepOfSection(2))).toEqual({ done: 0, total: 1 });
    expect(progressByStep(answers, []).has(stepOfSection(6))).toBe(false);
    expect(progressByStep(answers, []).has(DOCUMENTS_STEP)).toBe(false);
  });
});
