/**
 * The supplier assessment: every section and question, in order. The form,
 * the required-question checks, the Review page, reminders and the help chat
 * all read this one list, so a question is changed here and nowhere else.
 *
 * Answer keys (`q1_1_legal_name`…) are what is saved. A key keeps its name
 * while its meaning stays the same, so earlier answers (and "Copy my
 * answers") still fit; a new meaning gets a new key.
 */

export type Answers = Readonly<Record<string, unknown>>;

/** An answer option. `hint` is a short explanation shown under it. */
export interface Choice {
  value: string;
  hint?: string;
}

interface Base {
  /** Number shown before the question, e.g. "3.2". Unique. */
  ref: string;
  /** Where the answer is saved. */
  key: string;
  label: string;
  /** Short help under the question. */
  hint?: string;
  required?: boolean;
  /** Shown only when this returns true (follow-up questions). */
  showIf?: (answers: Answers) => boolean;
}

export type Question =
  | (Base & { kind: "text" | "email" | "tel" | "textarea"; placeholder?: string })
  /** A whole number: years, counts. */
  | (Base & { kind: "number"; min: number; max?: number; placeholder?: string })
  /** Pick one. */
  | (Base & { kind: "single"; options: readonly Choice[] })
  /** Pick one from a long list (a dropdown). */
  | (Base & { kind: "select"; options: readonly string[]; placeholder: string })
  /**
   * Pick any. `none` is the "None at the moment" option, which clears the
   * others; `otherKey` holds the text for the "Other" option.
   */
  | (Base & { kind: "multi"; options: readonly Choice[]; none?: string; otherKey?: string })
  /** Three raw material suppliers (rows). */
  | (Base & { kind: "suppliers" })
  /** Products, one row each (the product line sheet). */
  | (Base & { kind: "products" })
  /** How the production video is shared: upload, link or WhatsApp. */
  | (Base & { kind: "video"; docRef: string })
  /** Files for this question, uploaded right here. */
  | (Base & { kind: "upload"; docRef: string });

export interface Section {
  /** Section number, as in the question numbers. */
  number: number;
  title: string;
  intro: string;
  /** Shown only when this returns true. */
  showIf?: (answers: Answers) => boolean;
  questions: readonly Question[];
}

// ---- helpers ------------------------------------------------------------------

function text(answers: Answers, key: string): string {
  const value = answers[key];
  return typeof value === "string" ? value : "";
}

const startsYes = (key: string) => (a: Answers) => text(a, key).startsWith("Yes");
const is = (key: string, value: string) => (a: Answers) => text(a, key) === value;
const isNot = (key: string, value: string) => (a: Answers) => text(a, key) !== "" && text(a, key) !== value;
const choices = (...values: string[]): Choice[] => values.map((value) => ({ value }));

export const CRAFT_OPTION = "Craft-based production: we make products by hand using traditional skills or artisan techniques";
export const COMBINED_OPTION = "We combine more than one of the above";

/** Craft businesses answer the craft section (from their answer to 1.10). */
export function isCraft(answers: Answers): boolean {
  const description = answers.q1_10_description;
  return (
    Array.isArray(description) &&
    description.some(
      (d) => typeof d === "string" && (d.includes("Craft-based production") || d.includes(COMBINED_OPTION)),
    )
  );
}

export const INDIAN_STATES = [
  "Andaman and Nicobar Islands", "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chandigarh",
  "Chhattisgarh", "Dadra and Nagar Haveli and Daman and Diu", "Delhi (NCT)", "Goa", "Gujarat", "Haryana",
  "Himachal Pradesh", "Jammu and Kashmir", "Jharkhand", "Karnataka", "Kerala", "Ladakh", "Lakshadweep",
  "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya", "Mizoram", "Nagaland", "Odisha", "Puducherry",
  "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana", "Tripura", "Uttar Pradesh", "Uttarakhand",
  "West Bengal",
] as const;

export const GST_YES = "Yes: we are GST registered";
export const UDYAM_YES = "Yes: we are Udyam registered";
export const GST_BELOW_LIMIT = "No: our turnover is below the GST limit";
export const GST_APPLIED = "Applied: waiting for registration";
export const UDYAM_NOT_YET = "No: not registered yet";
export const UDYAM_APPLIED = "Applied: waiting for registration";
export const NONE_YET = "None at the moment";

export const ENV_CERTS = [
  "GOTS (Global Organic Textile Standard)",
  "OEKO-TEX Standard 100",
  "Organic certification",
  "ISO 14001 Environmental Management System",
  "BIS certification",
] as const;

export const SOCIAL_CERTS = [
  "Fair Trade certified",
  "SA8000 Social Accountability certification",
  "WFTO: World Fair Trade Organization member",
] as const;

export const GI_YES = "Yes: our craft has a GI tag";
export const PEHCHAAN_YES = "Yes: I or some of our artisans hold a Pehchaan Card";
export const CRAFTMARK_YES = "Yes: we hold Craftmark certification";

const SDGS: Choice[] = [
  { value: "SDG 1 No Poverty", hint: "Main livelihoods, low-income communities" },
  { value: "SDG 2 Zero Hunger", hint: "Food security, sustainable farming" },
  { value: "SDG 3 Good Health and Well-Being", hint: "Safe workplaces, non-toxic products" },
  { value: "SDG 4 Quality Education", hint: "Skill training, apprenticeships" },
  { value: "SDG 5 Gender Equality", hint: "Women owners, women workers" },
  { value: "SDG 6 Clean Water and Sanitation", hint: "Less water, clean production" },
  { value: "SDG 7 Affordable and Clean Energy", hint: "Solar and clean energy" },
  { value: "SDG 8 Decent Work and Economic Growth", hint: "Fair wages, safe, dignified work" },
  { value: "SDG 9 Industry, Innovation and Infrastructure", hint: "New materials, circular production" },
  { value: "SDG 10 Reduced Inequalities", hint: "Rural jobs, marginalised communities" },
  { value: "SDG 11 Sustainable Cities and Communities", hint: "Local buying, community resilience" },
  { value: "SDG 12 Responsible Consumption and Production", hint: "Sustainable materials, low waste" },
  { value: "SDG 13 Climate Action", hint: "Lower carbon, climate-resilient communities" },
  { value: "SDG 14 Life Below Water", hint: "Plastic-free, ocean-safe" },
  { value: "SDG 15 Life on Land", hint: "Forest-friendly, biodiversity-safe sourcing" },
  { value: "SDG 16 Peace, Justice and Strong Institutions", hint: "Legal compliance, ethical governance" },
  { value: "SDG 17 Partnerships for the Goals", hint: "Partnerships, fair supply chains" },
];

// ---- the sections -------------------------------------------------------------

export const SECTIONS: readonly Section[] = [
  {
    number: 1,
    title: "About your enterprise",
    intro: "Who you are. Answers from your documents are already filled in: please check them.",
    questions: [
      { ref: "1.1", key: "q1_1_legal_name", kind: "text", required: true, label: "Full legal name", hint: "As on your GST or Udyam certificate." },
      { ref: "1.2", key: "q1_2_brand_name", kind: "text", label: "Brand name", hint: "Only if different from your legal name." },
      { ref: "1.3", key: "q1_3_year_founded", kind: "number", min: 1800, required: true, label: "Year founded or registered", placeholder: "e.g. 2018" },
      { ref: "1.4", key: "q1_4_district", kind: "text", required: true, label: "District", placeholder: "e.g. Kutch" },
      { ref: "1.5", key: "q1_5_state", kind: "select", options: INDIAN_STATES, placeholder: "Choose your state", required: true, label: "State" },
      { ref: "1.6", key: "q1_6_email", kind: "email", required: true, label: "Contact email", hint: "We send your assessment report here." },
      { ref: "1.7", key: "q1_7_phone", kind: "tel", required: true, label: "Contact phone", placeholder: "+91 98765 43210" },
      {
        ref: "1.8", key: "q5_1_gst_registered", kind: "single", required: true, label: "Are you registered for GST?",
        options: choices(GST_YES, GST_BELOW_LIMIT, GST_APPLIED),
      },
      { ref: "1.8a", key: "q1_9_gstin", kind: "text", required: true, showIf: is("q5_1_gst_registered", GST_YES), label: "GSTIN", placeholder: "15 characters, e.g. 08AABCA1234B1Z5" },
      {
        ref: "1.9", key: "q5_2_udyam_registered", kind: "single", required: true, label: "Are you registered on Udyam (MSME)?",
        hint: "Free at udyam.gov.in with your Aadhaar and PAN.",
        options: choices(UDYAM_YES, UDYAM_NOT_YET, UDYAM_APPLIED),
      },
      { ref: "1.9a", key: "q1_8_udyam", kind: "text", required: true, showIf: is("q5_2_udyam_registered", UDYAM_YES), label: "Udyam registration number", placeholder: "UDYAM-XX-00-0000000" },
      {
        ref: "1.10", key: "q1_10_description", kind: "multi", required: true, label: "What describes your enterprise?", hint: "Pick all that apply.",
        options: [
          { value: CRAFT_OPTION },
          { value: "Sustainable materials: our products are made from natural, recycled, or plant-based materials" },
          { value: "Innovation-led: we use new materials or processes to reduce environmental impact (for example: products made from agricultural waste, biomaterials, or circular production)" },
          { value: "Responsible manufacturing: we focus on ethical working conditions, fair wages, and certified processes" },
          { value: COMBINED_OPTION },
        ],
      },
      {
        ref: "1.11", key: "q1_11_women_owned", kind: "single", required: true, label: "Is your enterprise women-owned or women-led?",
        hint: "Owned: women own more than half. Led: a woman runs it, even if ownership is shared.",
        options: choices("Yes: more than 50% is owned by women", "Yes: the business is led and managed by women (even if ownership is shared)", "Both: owned and led by women", "No"),
      },
      { ref: "1.12", key: "q1_12_cooperative", kind: "single", required: true, label: "Are you a cooperative, self-help group (SHG) or artisan collective?", options: choices("Yes", "No") },
      {
        ref: "1.12a", key: "q1_13_cooperative_desc", kind: "textarea", showIf: is("q1_12_cooperative", "Yes"), label: "How is it organised?",
        hint: "How many members, and who makes decisions.", placeholder: "e.g. 22 women weavers, each owns an equal share; an elected committee of 5 decides.",
      },
      {
        ref: "1.13", key: "q1_14_turnover", kind: "single", required: true, label: "Yearly sales (turnover)", hint: "Kept confidential. A best guess is fine.",
        options: choices("Up to ₹3 crore per year", "₹3 crore to ₹10 crore per year", "₹10 crore to ₹100 crore per year", "₹100 crore to ₹500 crore per year"),
      },
      {
        ref: "1.14", key: "q1_15_workers_count", kind: "number", min: 0, required: true, label: "How many people work with you regularly?",
        hint: "Full time, part time and regular piece-rate workers. Not one-off helpers.", placeholder: "e.g. 15",
      },
      { ref: "1.15", key: "q4_1_women_workers_count", kind: "number", min: 0, required: true, label: "How many of them are women?", placeholder: "e.g. 9" },
      {
        ref: "1.16", key: "q1_16_founding_story", kind: "textarea", required: true, label: "Your story",
        hint: "Why you started, and what makes your products different from what a hotel could buy elsewhere. A few honest sentences in your own words.",
      },
      { ref: "1.17", key: "q7_6_sdgs", kind: "multi", required: true, label: "Which UN Sustainable Development Goals do you contribute to most?", hint: "Pick only the ones that are truly yours.", options: SDGS },
      {
        ref: "1.18", key: "q7_7_sdg_contribution_sentence", kind: "text", required: true, label: "In one sentence, how do you contribute to the goal that matters most to you?",
        placeholder: "e.g. SDG 5: we are a women-led cooperative where weaving is the main income for 18 families.",
      },
    ],
  },
  {
    number: 2,
    title: "Your products",
    intro: "One row per product. You can type them in here, or fill in our Excel sheet and upload it.",
    questions: [{ ref: "2.1", key: "q2_products", kind: "products", required: true, label: "Your products" }],
  },
  {
    number: 3,
    title: "Environment",
    intro: "What you actually do today. No technical terms needed; a best answer is fine.",
    questions: [
      {
        ref: "3.1", key: "q3_1_water_source", kind: "single", required: true, label: "Where does the water for your production come from?",
        options: choices(
          "Municipal or piped water supply (water that comes through a tap from the government supply)",
          "Borewell or groundwater (a pump connected to underground water)",
          "Rainwater that is collected and stored",
          "A river, lake, or other surface water source nearby",
          "We use very little or no water in our production",
        ),
      },
      {
        ref: "3.2", key: "q3_2_water_reduction_action", kind: "single", required: true, label: "Have you done anything to use less water?",
        options: choices(
          "No: we have not focused on this yet",
          "We have made some small informal changes",
          "Yes: we have specific practices that reduce our water use",
          "Yes: we formally measure and track our water usage and have been reducing it over time",
        ),
      },
      {
        ref: "3.2a", key: "q3_2a_water_reduction_desc", kind: "textarea", showIf: isNot("q3_2_water_reduction_action", "No: we have not focused on this yet"),
        label: "What do you do?", placeholder: "e.g. We reuse the water from dyeing for the next wash.",
      },
      {
        ref: "3.3", key: "q3_2b_water_measured", kind: "single", required: true, label: "Have you ever measured how much water you use?",
        hint: "If you have a report, add it in Documents. Water per product goes in Your products.",
        options: choices(
          "Yes: a third party measured or audited our water use",
          "Yes: we measure it ourselves regularly",
          "No: we have not formally measured this",
          "We are in the process of measuring this now",
        ),
      },
      {
        ref: "3.4", key: "q3_2f_carbon_footprint_done", kind: "single", required: true, label: "Has a carbon footprint ever been calculated for your products or business?",
        hint: "How much CO2 your production causes. Footprint per product goes in Your products.",
        options: choices(
          "Yes: a third-party consultant or certification body calculated it for us",
          "Yes: we calculated it ourselves using a recognised methodology",
          "No: we have not done this yet",
          "We are in the process of doing this now",
        ),
      },
      {
        ref: "3.4a", key: "q3_2h_carbon_footprint_verifier", kind: "text", showIf: startsYes("q3_2f_carbon_footprint_done"),
        label: "Who calculated it, and how?", placeholder: "e.g. Green Audits India, GHG Protocol",
      },
      {
        ref: "3.5", key: "q3_6a_lca_done", kind: "single", label: "Has a Life Cycle Assessment (LCA) been done for any product?",
        hint: "A study of a product's impact from raw material to disposal. Most small enterprises haven't had one.",
        options: choices(
          "Yes: a full LCA has been completed by a third-party firm",
          "Yes: a simplified or screening LCA has been done",
          "No: we have not done an LCA",
          "I am not sure what this is",
        ),
      },
      {
        ref: "3.6", key: "q3_3_uses_chemicals", kind: "single", required: true, label: "Do you use any chemicals in production?",
        hint: "Dyes, bleaches, adhesives, varnishes, preservatives, cleaning or finishing chemicals.", options: choices("Yes", "No"),
      },
      {
        ref: "3.6a", key: "q3_4_chemicals_list", kind: "multi", showIf: is("q3_3_uses_chemicals", "Yes"), label: "Which ones?", otherKey: "q3_4_chemicals_other",
        options: choices(
          "Synthetic chemical dyes (for example: Reactive dyes, Disperse dyes, Acid dyes)",
          "Natural dyes (for example: indigo, turmeric, pomegranate rind, marigold, henna)",
          "Bleaching agents",
          "Chemical adhesives or bonding agents",
          "Preservatives or stabilisers",
          "Industrial cleaning chemicals",
          "Other",
        ),
      },
      {
        ref: "3.6b", key: "q3_5_chemical_approach", kind: "single", required: true, showIf: is("q3_3_uses_chemicals", "Yes"), label: "Which best describes the chemicals you use?",
        hint: "Be honest: this shows where you are today, it isn't a judgement.",
        options: choices(
          "We use some chemicals that could be harmful and we do not have specific controls in place",
          "We are aware of the concern and are working to replace or reduce harmful chemicals",
          "We have mostly moved to safe, natural inputs: very little or nothing harmful used",
          "Everything we use is non-toxic and safe: we have completely moved away from harmful chemicals",
        ),
      },
      {
        ref: "3.7", key: "q7_1_track_energy", kind: "single", required: true, label: "Do you keep track of your electricity or energy use?",
        options: choices(
          "No: we do not track this currently",
          "We have informal records, for example we keep our electricity bills",
          "Yes: we record our monthly energy use in a spreadsheet or logbook",
          "Yes: we have a formal energy management system and track renewable vs non-renewable energy",
        ),
      },
      {
        ref: "3.8", key: "q7_2_environmental_changes", kind: "single", required: true, label: "Have you made changes to reduce your environmental impact?",
        hint: "Energy, waste or materials.",
        options: choices(
          "No specific changes yet",
          "Yes: small changes to reduce waste or energy",
          "Yes: significant changes in our process, materials, or energy source",
          "Yes: our entire business was designed from the beginning to minimise environmental impact",
        ),
      },
      {
        ref: "3.8a", key: "q7_2a_changes_desc", kind: "textarea", showIf: isNot("q7_2_environmental_changes", "No specific changes yet"),
        label: "What did you change?", placeholder: "e.g. We replaced our diesel generator with rooftop solar in 2023.",
      },
      {
        ref: "3.9", key: "q3_6_environmental_certs", kind: "multi", required: true, label: "Which environmental certifications do you hold?",
        hint: "Add the certificates in Documents. Most young enterprises have none: that's fine.",
        none: NONE_YET, otherKey: "q3_6_certs_other",
        options: [...ENV_CERTS.map((value) => ({ value })), { value: NONE_YET }, { value: "Other" }],
      },
      {
        ref: "3.10", key: "q7_2b_sustainability_report", kind: "single", required: true, label: "Do you publish a sustainability or impact report?",
        hint: "Even a short yearly summary for customers counts. Add it in Documents.", options: choices("Yes", "No"),
      },
    ],
  },
  {
    number: 4,
    title: "People and community",
    intro: "The people who work with you and the community around you.",
    questions: [
      {
        ref: "4.1", key: "q4_2_primary_income_source", kind: "single", required: true, label: "Is this work the main income for the people who work with you?",
        options: choices(
          "Yes: for most or all of them, this is their primary livelihood (main source of income)",
          "For some it is their main income, for others it is additional income on top of another activity",
          "For most of them this is additional income, they have another primary livelihood like farming",
          "I am not sure",
        ),
      },
      { ref: "4.2", key: "q4_3_minimum_wage", kind: "single", required: true, label: "Is everyone paid at least the government minimum wage?", options: choices("Yes", "No", "Not sure") },
      {
        ref: "4.3", key: "q4_4_esi_enrolled", kind: "single", required: true, label: "Are your workers enrolled in ESI (Employees' State Insurance)?",
        hint: "Required with 10 or more employees earning up to ₹21,000 a month. Not registered doesn't disqualify you.",
        options: choices(
          "Yes: all our workers are enrolled in ESI",
          "Some workers are enrolled, not all",
          "No: we are not enrolled yet",
          "No: ESIC is currently not applicable to us (we are below the required employee numbers)",
          "We are a cooperative or self-employed structure: ESI does not apply to us in the same way",
          "I am not sure whether we are registered",
        ),
      },
      {
        ref: "4.4", key: "q4_5_worker_terms", kind: "single", required: true, label: "Is anything written down about pay and working conditions?",
        hint: "Letters, contracts or HR policies (pay, hours, leave, complaints). A simple signed letter counts.",
        options: choices(
          "Nothing written: we work on trust and verbal agreement",
          "Some things are written: letters, contracts or a few policies",
          "Yes: written contracts or HR policies that everyone gets when they join",
          "Yes: written, and independently verified",
        ),
      },
      {
        ref: "4.5", key: "q4_6_health_safety", kind: "single", required: true, label: "How would you describe health and safety at work?",
        hint: "Basic measures: masks, gloves, a first aid kit, clear walkways, good air.",
        options: choices(
          "We do not have any specific health or safety measures in place",
          "We have some basic informal safety measures, for example protective equipment is available",
          "We have documented safety practices that workers follow regularly",
          "We have a strong safety system: documented, workers are trained, and we review it regularly",
        ),
      },
      {
        ref: "4.6", key: "q4_7_social_certs", kind: "multi", required: true, label: "Which social certifications do you hold?",
        hint: "Add the certificates in Documents. Most enterprises have none at first: that's fine.",
        none: NONE_YET, otherKey: "q4_7_certs_other",
        options: [...SOCIAL_CERTS.map((value) => ({ value })), { value: NONE_YET }, { value: "Other" }],
      },
      {
        ref: "4.7", key: "q4_9_community_support", kind: "textarea", required: true, label: "How does your work support your local community?",
        placeholder: "e.g. All 18 artisans are women from our village; for 14 families this is their only income.",
      },
    ],
  },
  {
    number: 5,
    title: "Sourcing and compliance",
    intro: "Where your materials come from, and a few required declarations.",
    questions: [
      { ref: "5.1", key: "q5_3_legal_cases", kind: "single", required: true, label: "Are there any active legal cases or regulatory proceedings against your enterprise?", hint: "For example a tax dispute, labour complaint, environmental fine or court case.", options: choices("Yes", "No") },
      { ref: "5.1a", key: "q5_3a_legal_cases_desc", kind: "textarea", showIf: is("q5_3_legal_cases", "Yes"), label: "Briefly, what is it about?" },
      { ref: "5.2", key: "q5_4_product_recalls", kind: "single", required: true, label: "Any product safety complaints, recalls or regulatory actions in the last 2 years?", options: choices("Yes", "No") },
      { ref: "5.2a", key: "q5_4a_product_recalls_desc", kind: "textarea", showIf: is("q5_4_product_recalls", "Yes"), label: "Briefly, what happened and what did you change?" },
      { ref: "5.3", key: "q5_5_top_suppliers", kind: "suppliers", required: true, label: "Your top 3 raw material suppliers", hint: "Who you buy your main materials from. Tick \"We source it ourselves\" if you grow or collect it." },
      {
        ref: "5.4", key: "q5_6_pay_suppliers_on_time", kind: "single", required: true, label: "Do you pay your suppliers on time?",
        options: choices("Yes: we always pay on time or early", "Mostly yes: occasional delays happen", "Sometimes we are delayed in payment", "This is an area we need to improve"),
      },
      {
        ref: "5.5", key: "q5_7_sourcing_practice", kind: "single", required: true, label: "How do you choose your suppliers?",
        hint: "Fair treatment of workers, sustainable practices, local. If you have a written policy, add it in Documents.",
        options: choices(
          "We haven't thought about this formally yet",
          "We prefer good suppliers, but nothing is written",
          "We have written criteria or an ethics or sourcing policy",
          "We have a supplier code of conduct and check our suppliers against it",
          "Our ethics or sourcing practices are independently verified",
        ),
      },
    ],
  },
  {
    number: 6,
    title: "Craft and heritage",
    intro: "Your craft, where it comes from and who keeps it alive.",
    showIf: isCraft,
    questions: [
      { ref: "6.1", key: "q6_1_craft_forms", kind: "text", label: "Which craft forms do you use?", placeholder: "e.g. Bagru block printing, natural indigo dyeing" },
      { ref: "6.2", key: "q6_2_craft_tradition_age", kind: "single", label: "How old is this craft tradition in your region?", options: choices("Less than 50 years", "50 to 100 years", "100 to 500 years", "More than 500 years", "I am not sure") },
      { ref: "6.3", key: "q6_3_artisan_lineage", kind: "textarea", label: "How did your artisans learn it?", hint: "Who taught them, and who taught their teacher, if you know." },
      {
        ref: "6.4", key: "q6_4_gi_tag_held", kind: "single", label: "Does your craft have a Geographical Indication (GI) tag?",
        hint: "Government recognition that a craft belongs to a place, e.g. Bagru Print, Kutch Embroidery.",
        options: choices(GI_YES, "No: our craft does not have a GI tag", "I am not sure: please check for me"),
      },
      { ref: "6.4a", key: "q6_5_gi_tag_name", kind: "text", showIf: is("q6_4_gi_tag_held", GI_YES), label: "Name of the GI tag", placeholder: "e.g. Bagru Hand Block Print" },
      {
        ref: "6.5", key: "q6_6_pehchaan_card", kind: "single", label: "Do you or your artisans hold a Pehchaan Card?",
        hint: "The free artisan ID card from the Development Commissioner (Handicrafts).",
        options: choices(PEHCHAAN_YES, "No: we do not hold one", "I am not sure"),
      },
      { ref: "6.5a", key: "q6_7_pehchaan_card_number", kind: "text", showIf: is("q6_6_pehchaan_card", PEHCHAAN_YES), label: "One Pehchaan Card number, for verification", placeholder: "e.g. RJ/JAIPUR/1234567" },
      { ref: "6.6", key: "q6_8_craftmark_cert", kind: "single", label: "Do you hold Craftmark certification?", hint: "From AIACA; confirms products are handmade.", options: choices(CRAFTMARK_YES, "No", "I am not sure what this is") },
      {
        ref: "6.7", key: "q6_9_video_mode", kind: "video", docRef: "6.9_production_video", label: "Production video",
        hint: "Film your whole process on a phone, 5 to 10 minutes: tools, hands, materials, finished product. No editing. Only our assessment team sees it.",
      },
      { ref: "6.8", key: "q6_10_workspace_photos", kind: "upload", docRef: "6.10_workspace_photos", label: "Photos of your tools and workspace", hint: "5 to 10 photos: blocks, looms, dye vessels, frames, kilns." },
      {
        ref: "6.9", key: "q6_11_climate_challenges", kind: "single", label: "Does your area face serious climate challenges?",
        options: choices(
          "Yes: our area regularly faces drought or severe water shortage",
          "Yes: our area regularly experiences severe flooding during monsoon",
          "Yes: we are in a cyclone or storm-prone area",
          "We experience some climate stress but not severely",
          "No significant climate challenges in our area",
          "I am not sure: please check for me",
        ),
      },
      {
        ref: "6.10", key: "q6_12_artisan_livelihood", kind: "single", label: "Is this craft the main income for artisan families in your community?",
        options: choices(
          "Yes: for most artisan families in our community, this craft is their main income",
          "For some families yes, for others it is additional income on top of another activity",
          "For most families this is additional income, they have another primary livelihood",
          "I am not sure",
        ),
      },
      { ref: "6.11", key: "q6_14_craft_story", kind: "textarea", required: true, label: "Your craft story", hint: "Its history in your region, what makes your technique special, and the challenges your artisans face." },
    ],
  },
];

/** Every question, in form order, with its section number. */
export function allQuestions(): { section: Section; question: Question }[] {
  return SECTIONS.flatMap((section) => section.questions.map((question) => ({ section, question })));
}

/** Whether a question is on screen for these answers (its section too). */
export function isShown(section: Section, question: Question, answers: Answers): boolean {
  if (section.showIf && !section.showIf(answers)) return false;
  return !question.showIf || question.showIf(answers);
}
