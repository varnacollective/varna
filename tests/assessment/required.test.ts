import { describe, expect, it } from "vitest";
import { REQUIREMENTS, isFilled, missingRequired, progressByStep, type Answers } from "@/lib/assessment/required";

/** Every required answer filled, for a non-craft supplier not registered for GST or Udyam. */
function complete(): Record<string, unknown> {
  const answers: Record<string, unknown> = {};
  for (const r of REQUIREMENTS) if (r.key) answers[r.key] = "Answered";
  answers.q1_10_description = ["Manufacturing"];
  answers.q1_15_workers_count = 12;
  answers.q4_1_women_workers_count = 0;
  answers.q3_2b_water_measured = "No";
  answers.q5_1_gst_registered = "No: not registered";
  answers.q5_2_udyam_registered = "No: not registered";
  answers.q5_5_top_suppliers = [{ name: "Cotton mill", location: "Erode", supplies: "Yarn" }];
  // Conditional questions start unanswered.
  delete answers.q3_2c_water_consumption_per_unit;
  delete answers.q6_14_craft_story;
  return answers;
}

const refs = (answers: Answers, docs: { question_ref: string }[] = []) => missingRequired(answers, docs).map((r) => r.ref);

describe("required questions", () => {
  it("nothing is missing when every required answer is given", () => {
    expect(refs(complete())).toEqual([]);
  });

  it("an empty form is missing every question that always applies", () => {
    const missing = refs({});
    expect(missing).toContain("1.1");
    expect(missing).toContain("5.5");
    expect(missing).toContain("7.7");
    expect(missing).not.toContain("3.2c"); // only after "we measure water"
    expect(missing).not.toContain("6.14"); // only for craft businesses
    expect(missing).not.toContain("5.9"); // only when registered
  });

  it("counts 0 as an answer, but not blanks", () => {
    expect(isFilled(0)).toBe(true);
    expect(isFilled("   ")).toBe(false);
    expect(isFilled([])).toBe(false);
    const answers = { ...complete(), q1_16_founding_story: "  " };
    expect(refs(answers)).toEqual(["1.16"]);
  });

  it("asks for water per unit only when they measure water", () => {
    const answers = { ...complete(), q3_2b_water_measured: "Yes: we have a meter" };
    expect(refs(answers)).toEqual(["3.2c"]);
    expect(refs({ ...answers, q3_2c_water_consumption_per_unit: "4 litres" })).toEqual([]);
  });

  it("asks for the craft story only from craft businesses", () => {
    const answers = { ...complete(), q1_10_description: ["Craft-based production"] };
    expect(refs(answers)).toEqual(["6.14"]);
  });

  it("needs at least one named raw material supplier", () => {
    expect(refs({ ...complete(), q5_5_top_suppliers: [{ name: "", location: "", supplies: "" }] })).toEqual(["5.5"]);
  });

  it("needs the GST and Udyam certificates only from registered businesses", () => {
    const answers = {
      ...complete(),
      q5_1_gst_registered: "Yes: we are GST registered",
      q5_2_udyam_registered: "Yes: we are Udyam registered",
    };
    expect(missingRequired(answers, []).map((r) => r.label)).toEqual(["GST certificate upload", "Udyam certificate upload"]);
    expect(refs(answers, [{ question_ref: "5.9_gst_certificate" }, { question_ref: "5.9_udyam_certificate" }])).toEqual([]);
  });

  it("counts answered required questions per section", () => {
    const answers = { ...complete(), q2_1_products_overview: "" };
    expect(progressByStep(answers, []).get(2)).toEqual({ done: 0, total: 1 });
    expect(progressByStep(answers, []).get(1)).toEqual({ done: 12, total: 12 });
    expect(progressByStep(answers, []).has(6)).toBe(false);
  });
});
