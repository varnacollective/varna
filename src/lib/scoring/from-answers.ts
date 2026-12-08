import { validGstin, validUdyam } from "@/agents/documents/read-document";
import { productsOf, type Product } from "@/lib/assessment/products";
import { COMBINED_OPTION, CRAFT_OPTION, GST_BELOW_LIMIT, GST_YES, UDYAM_YES, type Answers } from "@/lib/assessment/questions";
import type { IndicatorId } from "./calculate";
import type { Condition, Evidence, Tier } from "./framework";
import { proposeTier, type TierProposal } from "./tier";

/**
 * Step 1 of scoring a supplier: the parts code can decide straight from the
 * questionnaire answers, where an answer option *is* a framework level.
 * Every proposal names the answers it came from. An answer alone is a claim,
 * so its evidence is None/Proxy; the document checks raise it later. What
 * needs judgement (E1, E3, C1–C3, R1–R4, parts of G1/G3/RK3) is left to the
 * AI step, and anything unclear becomes a flag for the reviewer.
 */

export interface Proposal {
  /** A number or the exact framework wording; `null` = missing. */
  input: number | string | null;
  evidence: Evidence | null;
  /** Answer keys (and product fields) the input came from. */
  sources: string[];
  reason: string;
}

export interface Deduction {
  block: "RK1" | "RK3";
  label: string;
  points: number;
  sources: string[];
  reason: string;
}

export interface AnswerProposals {
  tier: TierProposal;
  craftLed: boolean;
  materialInnovation: boolean;
  womenLed: boolean;
  indicators: Partial<Record<IndicatorId, Proposal>>;
  /** G1 and G3 checklist parts, so a reviewer (and the document step) can see each one. */
  checklists: { G1: ChecklistPart[]; G3: ChecklistPart[] };
  deductions: Deduction[];
  /** For the reviewer: anything unclear, inconsistent or to confirm. */
  flags: string[];
}

export interface ChecklistPart {
  label: string;
  points: number;
  max: number;
  sources: string[];
  /** Why it scored what it did; "decided later" parts are 0 until then. */
  note: string;
}

// ---- answer options → framework levels --------------------------------------
// Tests check every option of these questions is mapped, so a reworded option
// can't silently drop out of scoring.

export const TURNOVER_TIER: Readonly<Record<string, { tier: Tier; crore: number }>> = {
  "Up to ₹3 crore per year": { tier: "Micro A", crore: 3 },
  "₹3 crore to ₹10 crore per year": { tier: "Micro B", crore: 10 },
  "₹10 crore to ₹100 crore per year": { tier: "Small", crore: 100 },
  "₹100 crore to ₹500 crore per year": { tier: "Medium", crore: 500 },
};

export const CHEMICAL_LEVEL: Readonly<Record<string, Condition<"E5">>> = {
  "We use some chemicals that could be harmful and we do not have specific controls in place": "Hazardous chemicals",
  "We are aware of the concern and are working to replace or reduce harmful chemicals": "Partial substitution",
  "We have mostly moved to safe, natural inputs: very little or nothing harmful used": "Mostly safe inputs",
  "Everything we use is non-toxic and safe: we have completely moved away from harmful chemicals": "Non-toxic production",
};

/** Chemicals that cap "non-toxic" at "Mostly safe inputs" without a lab test. */
export const CAPPING_CHEMICALS: readonly string[] = [
  "Synthetic chemical dyes (for example: Reactive dyes, Disperse dyes, Acid dyes)",
  "Bleaching agents",
  "Chemical adhesives or bonding agents",
  "Preservatives or stabilisers",
  "Industrial cleaning chemicals",
];

export const SAFETY_LEVEL: Readonly<Record<string, Condition<"S4">>> = {
  "We do not have any specific health or safety measures in place": "No system",
  "We have some basic informal safety measures, for example protective equipment is available": "Informal measures",
  "We have documented safety practices that workers follow regularly": "Basic documented system",
  "We have a strong safety system: documented, workers are trained, and we review it regularly": "Strong H&S practices",
};

export const ETHICS_LEVEL: Readonly<Record<string, Condition<"G2">>> = {
  "We haven't thought about this formally yet": "No policy",
  "We prefer good suppliers, but nothing is written": "Informal commitment",
  "We have written criteria or an ethics or sourcing policy": "Documented ethics process",
  "We have a supplier code of conduct and check our suppliers against it": "Documented ethics process",
  "Our ethics or sourcing practices are independently verified": "Auditable governance system",
};

/** Packaging of the main product; `null` = needs a person (mixed or typed freely). */
export const PACKAGING_LEVEL: Readonly<Record<string, Condition<"E6"> | null>> = {
  "No packaging": "Plastic-free packaging",
  "Recycled paper or cardboard": "Plastic-free packaging",
  "New paper or cardboard": "Plastic-free packaging",
  "Cloth or jute": "Plastic-free packaging",
  Glass: "Plastic-free packaging",
  "Metal or tin": "Plastic-free packaging",
  "Compostable or plant-based": "Plastic-free packaging",
  "Recyclable plastic": "Recyclable packaging",
  "Single-use plastic": "Conventional plastic",
  "Mixed materials": null,
};

const INNOVATION_OPTION = "Innovation-led:";
const WOMEN_LED = ["Yes: more than 50% is owned by women", "Yes: the business is led and managed by women (even if ownership is shared)", "Both: owned and led by women"];
const ESI_OK = [
  "Yes: all our workers are enrolled in ESI",
  "No: ESIC is currently not applicable to us (we are below the required employee numbers)",
  "We are a cooperative or self-employed structure: ESI does not apply to us in the same way",
];
const NOTHING_WRITTEN = "Nothing written: we work on trust and verbal agreement";
const PAYS_ON_TIME = "Yes: we always pay on time or early";
const PAYS_MOSTLY = "Mostly yes: occasional delays happen";

/**
 * Varna's working rule while the form asks only yes/no on minimum wage and
 * has no payslip upload: "Yes" is entered as ratio 1.05 at None/Proxy, as in
 * the backend workbook.
 */
export const ASSUMED_WAGE_RATIO = 1.05;

// ---- helpers ----------------------------------------------------------------

const NON_ANSWERS = new Set(["na", "n.a.", "n/a", "noted", "will do", "will upload", "uploaded", "confidential", "-", "nil"]);

function str(answers: Answers, key: string): string {
  const value = answers[key];
  if (typeof value !== "string") return "";
  const v = value.trim();
  return NON_ANSWERS.has(v.toLowerCase()) ? "" : v;
}

function list(answers: Answers, key: string): string[] {
  const value = answers[key];
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
}

function num(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string") return null;
  const cleaned = value.replace(/[,%\s]/g, "");
  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) return null;
  return Number(cleaned);
}

const claim = (input: number | string, sources: string[], reason: string): Proposal => ({
  input,
  evidence: "None/Proxy",
  sources,
  reason,
});
const missing = (sources: string[], reason: string): Proposal => ({ input: null, evidence: null, sources, reason });

/** The main product: the one marked hero, or the only product. */
export function mainProduct(products: Product[]): { product: Product; index: number } | null {
  const hero = products.findIndex((p) => p.hero === "Yes");
  if (hero >= 0) return { product: products[hero] as Product, index: hero };
  return products.length === 1 ? { product: products[0] as Product, index: 0 } : null;
}

interface SupplierRow {
  name: string;
  location: string;
  isSelfSourced: boolean;
}

function supplierRows(value: unknown): SupplierRow[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((row: unknown) => {
    if (typeof row !== "object" || row === null) return [];
    const r = row as Record<string, unknown>;
    const s = (k: string) => {
      const v = typeof r[k] === "string" ? r[k].trim() : "";
      return NON_ANSWERS.has(v.toLowerCase()) ? "" : v;
    };
    const out = { name: s("name"), location: s("location"), isSelfSourced: r.isSelfSourced === true };
    return out.name || out.location || out.isSelfSourced ? [out] : [];
  });
}

// ---- the proposals ----------------------------------------------------------

export interface TierCheck {
  by: "employees" | "years";
  /** Plain words, e.g. "its 34 workers" or "its 12 years in business". */
  what: string;
  tier: Tier | null;
  /** Only Micro A is scored differently (no Responsible sourcing). */
  changesScore: boolean;
}

/** The tier from turnover, and where workers or years in business point elsewhere. */
export function tierFacts(answers: Answers, now: Date): { proposal: TierProposal; checks: TierCheck[] } {
  const turnover = TURNOVER_TIER[str(answers, "q1_14_turnover")];
  const workers = num(answers.q1_15_workers_count);
  const founded = num(answers.q1_3_year_founded);
  const years = founded === null ? null : now.getFullYear() - founded;
  const proposal = proposeTier({ turnoverCrore: turnover?.crore ?? null, employees: workers, years });
  const checks = proposal.mismatches.map((m): TierCheck => ({
    ...m,
    what: m.by === "employees" ? `its ${String(workers)} workers` : `its ${String(years)} years in business`,
    changesScore: m.tier === null || (m.tier === "Micro A") !== (proposal.tier === "Micro A"),
  }));
  return { proposal, checks };
}

export function proposeFromAnswers(answers: Answers, now: Date): AnswerProposals {
  const flags: string[] = [];
  const indicators: Partial<Record<IndicatorId, Proposal>> = {};
  const deductions: Deduction[] = [];

  // Enterprise facts.
  const sizing = tierFacts(answers, now);
  const tier = sizing.proposal;
  const workers = num(answers.q1_15_workers_count);
  if (tier.tier === null) flags.push("Tier: no turnover answer; a person sets the tier.");
  for (const m of sizing.checks) {
    if (m.changesScore) flags.push(`Tier: turnover puts it in ${String(tier.tier)}, but ${m.what} fit ${m.tier ?? "above Medium"}. That changes whether Responsible sourcing counts; confirm the size.`);
  }

  const description = list(answers, "q1_10_description");
  const craftLed = description.includes(CRAFT_OPTION) || description.includes(COMBINED_OPTION);
  if (description.includes(COMBINED_OPTION) && !description.includes(CRAFT_OPTION)) {
    flags.push("Craft-led: the supplier picked \"we combine more than one\" without craft; confirm whether it is craft-led.");
  }
  if (craftLed && str(answers, "q6_1_craft_forms") === "") {
    flags.push("Craft-led: ticked in 1.10, but no craft form is named in 6.1; check it really is craft.");
  }
  const materialInnovation = description.some((d) => d.startsWith(INNOVATION_OPTION));
  const womenLed = WOMEN_LED.includes(str(answers, "q1_11_women_owned"));

  // E2, E6: the main product.
  const products = productsOf(answers.q2_products);
  const main = mainProduct(products);
  if (!main && products.length > 1) flags.push("Products: no product is marked as the best-known one; E2 and E6 need the main product.");
  const at = (field: string) => (main ? [`q2_products[${String(main.index)}].${field}`] : ["q2_products"]);

  const share = main ? num(main.product.sustainable_pct) : null;
  indicators.E2 =
    share !== null && share >= 0 && share <= 100
      ? claim(share, at("sustainable_pct"), `Main product: ${String(share)}% sustainable material (supplier's figure).`)
      : missing(at("sustainable_pct"), "No usable % sustainable material for the main product.");

  const packaging = main?.product.packaging_type.trim() ?? "";
  const packagingLevel = PACKAGING_LEVEL[packaging];
  if (packagingLevel) {
    indicators.E6 = claim(packagingLevel, at("packaging_type"), `Main product packed in "${packaging}".`);
  } else {
    indicators.E6 = missing(at("packaging_type"), packaging ? `Packaging "${packaging}" needs a person to place.` : "No packaging given for the main product.");
    if (packaging) flags.push(`E6: packaging "${packaging}" doesn't map to one level; choose it.`);
  }
  if (packaging === "Single-use plastic") {
    deductions.push({ block: "RK3", label: "High plastic dependency", points: 20, sources: at("packaging_type"), reason: "Main product is packed in single-use plastic." });
  }

  // E1, E4: no comparison with the conventional product is asked.
  indicators.E1 = missing(
    ["q3_2f_carbon_footprint_done", "q2_products"],
    "No carbon reduction vs a conventional product; only a report with a like-for-like comparison can fill this.",
  );
  indicators.E4 = claim(0, ["q3_2_water_reduction_action", "q3_2b_water_measured"], "No measured reduction per unit vs conventional: recorded as 0%.");

  // E5: chemicals.
  if (str(answers, "q3_3_uses_chemicals") === "No") {
    indicators.E5 = claim("Non-toxic production", ["q3_3_uses_chemicals"], "Says no chemicals are used in production.");
  } else {
    const level = CHEMICAL_LEVEL[str(answers, "q3_5_chemical_approach")];
    if (level) {
      const capping = list(answers, "q3_4_chemicals_list").filter((c) => CAPPING_CHEMICALS.includes(c));
      const capped = level === "Non-toxic production" && capping.length > 0;
      indicators.E5 = claim(
        capped ? "Mostly safe inputs" : level,
        ["q3_5_chemical_approach", "q3_4_chemicals_list"],
        capped ? `Says non-toxic but lists ${capping.join(", ")}: capped at Mostly safe inputs without a lab test.` : `Chemicals: "${level}".`,
      );
      if (level === "Hazardous chemicals") {
        deductions.push({ block: "RK3", label: "Hazardous materials", points: 40, sources: ["q3_5_chemical_approach"], reason: "Says it uses harmful chemicals without controls." });
      }
    } else {
      indicators.E5 = missing(["q3_3_uses_chemicals", "q3_5_chemical_approach"], "Chemical use not answered.");
    }
  }

  // S1, S2: people.
  const women = num(answers.q4_1_women_workers_count);
  indicators.S1 =
    workers !== null && Number.isInteger(workers) && workers >= 0
      ? claim(workers, ["q1_15_workers_count"], `${String(workers)} people work regularly.`)
      : missing(["q1_15_workers_count"], "Worker count not answered.");
  if (workers !== null && workers > 0 && women !== null && women >= 0 && women <= workers) {
    const pct = (women / workers) * 100;
    indicators.S2 = claim(pct, ["q4_1_women_workers_count", "q1_15_workers_count"], `${String(women)} of ${String(workers)} workers are women.`);
  } else {
    indicators.S2 = missing(["q4_1_women_workers_count", "q1_15_workers_count"], "Women's share can't be worked out from the answers.");
    if (women !== null && workers !== null && women > workers) flags.push("S2: more women workers than workers in total; check the answers.");
  }

  // S3: wages (yes/no only; Varna's rule).
  const wage = str(answers, "q4_3_minimum_wage");
  if (wage === "Yes") {
    indicators.S3 = claim(ASSUMED_WAGE_RATIO, ["q4_3_minimum_wage"], `Says everyone gets at least minimum wage; no payslips, so ratio ${String(ASSUMED_WAGE_RATIO)} at None/Proxy (Varna's rule).`);
  } else {
    indicators.S3 = missing(["q4_3_minimum_wage"], wage === "No" ? "Says not everyone gets minimum wage." : "Minimum wage not confirmed.");
    if (wage === "No") {
      flags.push("S3: the supplier says not everyone gets minimum wage. Hard stop: a person must look at this.");
      deductions.push({ block: "RK1", label: "Labour violation", points: 20, sources: ["q4_3_minimum_wage"], reason: "Says not everyone is paid minimum wage." });
    }
    if (wage === "Not sure") flags.push("S3: \"not sure\" about minimum wage; scored at the lowest band.");
  }

  // S4: health and safety.
  const safety = SAFETY_LEVEL[str(answers, "q4_6_health_safety")];
  indicators.S4 = safety ? claim(safety, ["q4_6_health_safety"], `Health and safety: "${safety}".`) : missing(["q4_6_health_safety"], "Health and safety not answered.");

  // G1: legal checklist (the product-certification part is decided later).
  const gst = str(answers, "q5_1_gst_registered");
  const gstin = str(answers, "q1_9_gstin");
  const udyam = str(answers, "q5_2_udyam_registered");
  const udyamNo = str(answers, "q1_8_udyam");
  const gstOk = gst === GST_YES && validGstin(gstin) !== null;
  if (gst === GST_YES && !gstOk) {
    flags.push(/^U.{20}$/i.test(gstin.replace(/\s+/g, "")) ? "G1: the GSTIN field holds a CIN, not a GSTIN." : "G1: the GSTIN fails its format or check character.");
  }
  const udyamOk = udyam === UDYAM_YES && validUdyam(udyamNo) !== null;
  if (udyam === UDYAM_YES && !udyamOk) flags.push("G1: the Udyam number is not in the Udyam format.");
  const cases = str(answers, "q5_3_legal_cases");
  const esi = str(answers, "q4_4_esi_enrolled");
  const terms = str(answers, "q4_5_worker_terms");
  const labourOk = ESI_OK.includes(esi) && terms !== "" && terms !== NOTHING_WRITTEN;
  const g1: ChecklistPart[] = [
    { label: "GST registered and valid", points: gstOk ? 25 : 0, max: 25, sources: ["q5_1_gst_registered", "q1_9_gstin"], note: gstOk ? "Registered; GSTIN passes its check." : gst === GST_BELOW_LIMIT ? "Below the GST limit." : "Not registered or GSTIN invalid." },
    { label: "Udyam registered and valid", points: udyamOk ? 25 : 0, max: 25, sources: ["q5_2_udyam_registered", "q1_8_udyam"], note: udyamOk ? "Registered; number in Udyam format." : "Not registered or number invalid." },
    { label: "No active proceedings", points: cases === "No" ? 25 : 0, max: 25, sources: ["q5_3_legal_cases"], note: cases === "No" ? "Says none." : "Has proceedings or didn't answer." },
    { label: "Labour-law compliance", points: labourOk ? 15 : 0, max: 15, sources: ["q4_4_esi_enrolled", "q4_5_worker_terms"], note: labourOk ? "ESI in order and terms written down." : "ESI not in order or nothing written." },
    { label: "Product certification where needed", points: 0, max: 10, sources: ["q2_products"], note: "Decided later: depends on the product category and the documents." },
  ];
  indicators.G1 = claim(g1.reduce((s, p) => s + p.points, 0), g1.flatMap((p) => p.sources), "Legal checklist from the answers (product certification decided later).");

  if (cases === "Yes") deductions.push({ block: "RK1", label: "Active legal or regulatory proceedings", points: 40, sources: ["q5_3_legal_cases", "q5_3a_legal_cases_desc"], reason: "Says there are active proceedings." });
  if (gst !== "" && gst !== GST_YES && gst !== GST_BELOW_LIMIT) deductions.push({ block: "RK1", label: "GST non-compliant", points: 20, sources: ["q5_1_gst_registered"], reason: `GST: "${gst}".` });
  if (udyam !== "" && udyam !== UDYAM_YES) deductions.push({ block: "RK1", label: "Udyam missing", points: 15, sources: ["q5_2_udyam_registered"], reason: `Udyam: "${udyam}".` });
  if (str(answers, "q5_4_product_recalls") === "Yes") deductions.push({ block: "RK1", label: "Product safety issue", points: 25, sources: ["q5_4_product_recalls", "q5_4a_product_recalls_desc"], reason: "Reports a product safety complaint, recall or action." });

  // G2: ethics.
  const ethics = ETHICS_LEVEL[str(answers, "q5_7_sourcing_practice")];
  indicators.G2 = ethics ? claim(ethics, ["q5_7_sourcing_practice"], `Sourcing practice: "${ethics}".`) : missing(["q5_7_sourcing_practice"], "Sourcing practice not answered.");

  // G3: sourcing checklist (not assessed for Micro A).
  const rows = supplierRows(answers.q5_5_top_suppliers);
  const named = rows.length > 0 && rows.every((r) => r.isSelfSourced || r.name !== "");
  const located = rows.length > 0 && rows.every((r) => r.isSelfSourced || r.location !== "");
  const pays = str(answers, "q5_6_pay_suppliers_on_time");
  if (pays === PAYS_MOSTLY) flags.push("G3: pays \"mostly on time\"; the workbook gives payment points only for always on time. Confirm.");
  const g3: ChecklistPart[] = [
    { label: "Named suppliers", points: named ? 30 : 0, max: 30, sources: ["q5_5_top_suppliers"], note: named ? `${String(rows.length)} supplier(s) named.` : "Suppliers not named." },
    { label: "Supplier locations", points: located ? 25 : 0, max: 25, sources: ["q5_5_top_suppliers"], note: located ? "Places given." : "Places missing." },
    { label: "No illegal sources", points: 0, max: 25, sources: ["q5_5_top_suppliers"], note: "Decided later: no question asks this; judged from the suppliers and documents." },
    { label: "Fair payment", points: pays === PAYS_ON_TIME ? 20 : 0, max: 20, sources: ["q5_6_pay_suppliers_on_time"], note: pays === PAYS_ON_TIME ? "Always pays on time or early." : "Not always on time." },
  ];
  // RK3: untraceable sources. Partly traceable (some names or places missing)
  // takes 15 of the 25, as in the manual's worked example.
  const traced = rows.filter((r) => r.isSelfSourced || (r.name !== "" && r.location !== "")).length;
  if (traced < rows.length || rows.length === 0) {
    const partly = traced > 0 || rows.some((r) => r.name !== "" || r.location !== "");
    deductions.push({
      block: "RK3",
      label: "Untraceable sources",
      points: partly ? 15 : 25,
      sources: ["q5_5_top_suppliers"],
      reason: partly ? `Only ${String(traced)} of ${String(rows.length)} main suppliers named with a place.` : "No main supplier named or located.",
    });
  }

  if (tier.tier !== "Micro A") {
    indicators.G3 = claim(g3.reduce((s, p) => s + p.points, 0), ["q5_5_top_suppliers", "q5_6_pay_suppliers_on_time"], "Sourcing checklist from the answers (illegal sources decided later).");
  }

  return { tier, craftLed, materialInnovation, womenLed, indicators, checklists: { G1: g1, G3: g3 }, deductions, flags };
}
