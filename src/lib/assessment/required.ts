/**
 * Which questions a supplier must answer before submitting the assessment.
 * The one place this is decided: the Review page and the submit API both
 * use it. Taken from the questions marked * in the form; to change what is
 * required, change this list.
 */

export type Answers = Readonly<Record<string, unknown>>;

export interface UploadedDoc {
  question_ref?: string | null;
}

export interface Requirement {
  /** Question number as shown in the form, e.g. "3.2b". */
  ref: string;
  label: string;
  /** The form step (section) the question is on. */
  step: number;
  /** Whether it applies to this supplier (some questions only show after another answer). */
  applies?: (answers: Answers) => boolean;
  /** Whether it has been answered. Defaults to "the answer field is filled in". */
  done?: (answers: Answers, docs: readonly UploadedDoc[]) => boolean;
  /** The answer field, for the default check. */
  key?: string;
}

export function isFilled(value: unknown): boolean {
  if (value === undefined || value === null) return false;
  if (typeof value === "string") return value.trim().length > 0;
  if (typeof value === "number") return Number.isFinite(value);
  if (Array.isArray(value)) return value.length > 0;
  return true;
}

function text(answers: Answers, key: string): string {
  const value = answers[key];
  return typeof value === "string" ? value : "";
}

/** Craft businesses answer section 6 (the form shows it from the 1.10 answer). */
export function isCraft(answers: Answers): boolean {
  const description = answers.q1_10_description;
  return (
    Array.isArray(description) &&
    description.some(
      (d) => typeof d === "string" && (d.includes("Craft-based production") || d.includes("We combine more than one of the above")),
    )
  );
}

const hasDoc = (ref: string) => (_answers: Answers, docs: readonly UploadedDoc[]) => docs.some((d) => d.question_ref === ref);

export const REQUIREMENTS: readonly Requirement[] = [
  { ref: "1.1", label: "Full legal name", step: 1, key: "q1_1_legal_name" },
  { ref: "1.3", label: "Year founded", step: 1, key: "q1_3_year_founded" },
  { ref: "1.4", label: "District", step: 1, key: "q1_4_district" },
  { ref: "1.5", label: "State", step: 1, key: "q1_5_state" },
  { ref: "1.6", label: "Contact email", step: 1, key: "q1_6_email" },
  { ref: "1.7", label: "Contact phone", step: 1, key: "q1_7_phone" },
  { ref: "1.10", label: "What describes your enterprise", step: 1, key: "q1_10_description" },
  { ref: "1.11", label: "Women-owned or women-led", step: 1, key: "q1_11_women_owned" },
  { ref: "1.12", label: "Cooperative or collective", step: 1, key: "q1_12_cooperative" },
  { ref: "1.14", label: "Annual turnover", step: 1, key: "q1_14_turnover" },
  { ref: "1.15", label: "Number of workers", step: 1, key: "q1_15_workers_count" },
  { ref: "1.16", label: "Founding story", step: 1, key: "q1_16_founding_story" },

  { ref: "2.1", label: "Products overview", step: 2, key: "q2_1_products_overview" },

  { ref: "3.1", label: "Water source", step: 3, key: "q3_1_water_source" },
  { ref: "3.2", label: "Water saving actions", step: 3, key: "q3_2_water_reduction_action" },
  { ref: "3.2b", label: "Whether you measure water use", step: 3, key: "q3_2b_water_measured" },
  {
    ref: "3.2c",
    label: "Water used per unit",
    step: 3,
    key: "q3_2c_water_consumption_per_unit",
    applies: (a) => text(a, "q3_2b_water_measured").startsWith("Yes"),
  },
  { ref: "3.2f", label: "Carbon footprint", step: 3, key: "q3_2f_carbon_footprint_done" },
  { ref: "3.3", label: "Use of chemicals", step: 3, key: "q3_3_uses_chemicals" },
  { ref: "3.5", label: "Approach to chemicals", step: 3, key: "q3_5_chemical_approach" },
  { ref: "3.6", label: "Environmental certifications", step: 3, key: "q3_6_environmental_certs" },

  { ref: "4.1", label: "Number of women workers", step: 4, key: "q4_1_women_workers_count" },
  { ref: "4.2", label: "Main source of income for workers", step: 4, key: "q4_2_primary_income_source" },
  { ref: "4.3", label: "Minimum wage", step: 4, key: "q4_3_minimum_wage" },
  { ref: "4.4", label: "ESI registration", step: 4, key: "q4_4_esi_enrolled" },
  { ref: "4.5", label: "Written agreements with workers", step: 4, key: "q4_5_written_agreements" },
  { ref: "4.6", label: "Health and safety", step: 4, key: "q4_6_health_safety" },
  { ref: "4.7", label: "Social certifications", step: 4, key: "q4_7_social_certs" },
  { ref: "4.9", label: "Support for the community", step: 4, key: "q4_9_community_support" },

  { ref: "5.1", label: "GST registration", step: 5, key: "q5_1_gst_registered" },
  { ref: "5.2", label: "Udyam registration", step: 5, key: "q5_2_udyam_registered" },
  { ref: "5.3", label: "Legal cases", step: 5, key: "q5_3_legal_cases" },
  { ref: "5.4", label: "Product recalls", step: 5, key: "q5_4_product_recalls" },
  {
    ref: "5.5",
    label: "Top raw material suppliers",
    step: 5,
    done: (a) =>
      Array.isArray(a.q5_5_top_suppliers) &&
      a.q5_5_top_suppliers.some((row: unknown) => typeof row === "object" && row !== null && isFilled((row as { name?: unknown }).name)),
  },
  { ref: "5.6", label: "Paying your suppliers on time", step: 5, key: "q5_6_pay_suppliers_on_time" },
  {
    ref: "5.9",
    label: "GST certificate upload",
    step: 5,
    applies: (a) => text(a, "q5_1_gst_registered").startsWith("Yes"),
    done: hasDoc("5.9_gst_certificate"),
  },
  {
    ref: "5.9",
    label: "Udyam certificate upload",
    step: 5,
    applies: (a) => text(a, "q5_2_udyam_registered").startsWith("Yes"),
    done: hasDoc("5.9_udyam_certificate"),
  },

  { ref: "6.14", label: "Your craft tradition", step: 6, key: "q6_14_craft_story", applies: isCraft },

  { ref: "7.1", label: "Tracking energy use", step: 7, key: "q7_1_track_energy" },
  { ref: "7.2", label: "Changes to reduce your impact", step: 7, key: "q7_2_environmental_changes" },
  { ref: "7.2b", label: "Sustainability report", step: 7, key: "q7_2b_sustainability_report" },
  { ref: "7.4", label: "How you choose suppliers", step: 7, key: "q7_4_supplier_consideration" },
  { ref: "7.5", label: "Certifications and schemes", step: 7, key: "q7_5_all_certifications" },
  { ref: "7.6", label: "UN Sustainable Development Goals", step: 7, key: "q7_6_sdgs" },
  { ref: "7.7", label: "Your main SDG contribution", step: 7, key: "q7_7_sdg_contribution_sentence" },
];

/** The required questions still unanswered, in form order. */
export function missingRequired(answers: Answers, docs: readonly UploadedDoc[]): Requirement[] {
  return REQUIREMENTS.filter((r) => {
    if (r.applies && !r.applies(answers)) return false;
    if (r.done) return !r.done(answers, docs);
    return r.key === undefined || !isFilled(answers[r.key]);
  });
}

/** Required questions that apply to this supplier, per step: [answered, total]. */
export function progressByStep(answers: Answers, docs: readonly UploadedDoc[]): Map<number, { done: number; total: number }> {
  const missing = new Set(missingRequired(answers, docs));
  const result = new Map<number, { done: number; total: number }>();
  for (const r of REQUIREMENTS) {
    if (r.applies && !r.applies(answers)) continue;
    const entry = result.get(r.step) ?? { done: 0, total: 0 };
    entry.total += 1;
    if (!missing.has(r)) entry.done += 1;
    result.set(r.step, entry);
  }
  return result;
}
