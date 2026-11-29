import type { SupabaseClient } from "@supabase/supabase-js";
import { toNumberOrNull } from "@/lib/dashboard-values";

// Report data for the PDF exports (hotel and group). Every value comes from one hotel's
// database rows; a missing value stays null and the PDF shows "No data yet". Nothing is invented.

export interface HotelSupplierReportItem {
  enterpriseId: string;
  enterpriseName: string;
  tier: string;
  varnaScore: number | null;
  band: string;
  eScore: number | null;
  sScore: number | null;
  gScore: number | null;
  cScore: number | null;
  spend: number | null;
  units: number | null;
  category: string;
  confidencePct: number | null;
  womenPercent: number | null;
  wageRatio: number | null;
  city: string;
  state: string;
  roadmapAction1: string | null;
  action1UpliftPts: number | null;
  action1Effort: string | null;
}

export interface HotelOrderItem {
  orderId: string;
  orderDate: string;
  enterpriseName: string;
  category: string;
  valueInr: number | null;
  units: number | null;
  status: string;
}

export interface HotelCategorySpendItem {
  categoryName: string;
  spend: number | null;
  percentage: number | null;
  units: number | null;
}

export interface HotelSubCriterionScore {
  code: string;
  name: string;
  score: number | null;
  pillar: "E" | "S" | "G" | "C";
}

export interface HotelReportData {
  client: {
    clientId: string;
    clientName: string;
    propertyType: string;
    city: string;
    country: string;
    parentGroup: string | null;
    logoPath: string | null;
    reportingPeriod: string | null;
  };
  summary: {
    varnaScore: number | null;
    band: string;
    eScore: number | null;
    sScore: number | null;
    gScore: number | null;
    cScore: number | null;
    totalSpend: number | null;
    totalOrders: number | null;
    totalUnits: number | null;
    co2eAvoidedKg: number | null;
    treesEquivalent: number | null;
    carKmAvoided: number | null;
    activeSuppliersCount: number;
    womenWorkforcePercent: number | null;
    avgWageRatio: number | null;
  };
  subCriteria: {
    e: HotelSubCriterionScore[];
    s: HotelSubCriterionScore[];
    g: HotelSubCriterionScore[];
    c: HotelSubCriterionScore[];
  };
  categorySpend: HotelCategorySpendItem[];
  suppliers: HotelSupplierReportItem[];
  orders: HotelOrderItem[];
  executiveSummary: string;
}

export interface GroupRollupData {
  parentGroup: string;
  totalProperties: number;
  totalSpend: number | null;
  totalOrders: number | null;
  totalCo2eAvoidedKg: number | null;
  treesEquivalent: number | null;
  avgVarnaScore: number | null;
  avgE: number | null;
  avgS: number | null;
  avgG: number | null;
  avgC: number | null;
  hotels: HotelReportData[];
}

/** Shown where a value is missing. */
export const NOT_RATED = "Not rated";

export function scoreBand(score: number): string {
  if (score >= 85) return "Varna Leader";
  if (score >= 70) return "Advanced";
  if (score >= 55) return "Emerging";
  if (score >= 40) return "Foundational";
  return "Not Ready";
}

export function scoreColor(score: number): string {
  if (score >= 85) return "#556B55"; // Sage/Green
  if (score >= 70) return "#6F848F"; // Slate/Navy
  if (score >= 55) return "#A89C82"; // Gold/Sand
  if (score >= 40) return "#B85333"; // Clay/Brown
  return "#7A3F1E"; // Dark Rust
}

/** EPA factors the dashboard also uses: kg CO2e absorbed per mature tree per year, km driven per kg CO2e. */
const KG_CO2E_PER_TREE = 22;
const CAR_KM_PER_KG_CO2E = 4.1;

// ─── Database rows (the Supabase clients are untyped) ────────────────────────

type Num = number | string | null;

export interface ClientRow {
  client_id: string;
  client_name: string | null;
  property_type: string | null;
  city: string | null;
  country: string | null;
  parent_group: string | null;
  logo_path: string | null;
}

export interface ClientSummaryRow {
  total_spend_inr_auto: Num;
  total_orders_auto: Num;
  total_units_auto: Num;
  avg_varna_score: Num;
  avg_e_score: Num;
  avg_s_score: Num;
  avg_g_score: Num;
  avg_c_score_craft_only: Num;
  total_co2e_avoided_kg_auto: Num;
  trees_equivalent: Num;
  car_km_avoided: Num;
  reporting_period: string | null;
  [subCriterion: string]: Num | undefined;
}

export interface SupplierLinkRow {
  enterprise_id: string | null;
  enterprise_name_auto: string | null;
  tier_auto: string | null;
  varna_score_auto: Num;
  band_auto: string | null;
  e_score_auto: Num;
  s_score_auto: Num;
  g_score_auto: Num;
  c_score_auto: Num;
  orders_inr_ytd_auto: Num;
  units_ytd_auto: Num;
  evaluation_cluster_auto: string | null;
}

export interface CategorySpendRow {
  category_name: string | null;
  total_spend_inr_auto: Num;
  pct_of_client_total_spend_auto: Num;
  total_units_auto: Num;
}

export interface OrderRow {
  order_id: string | null;
  order_date: string | null;
  enterprise_name_auto: string | null;
  enterprise_id_auto: string | null;
  category_auto: string | null;
  order_value_inr_auto: Num;
  qty_units: Num;
  order_status: string | null;
}

export interface ConfidenceRow {
  supplier: string | null;
  confidence_pct: Num;
}

export interface AssessmentRow {
  enterprise_id: string | null;
  s2_gender_input_pct_women: Num;
  s3_wages_input_wage_ratio: Num;
  tier_used_auto: string | null;
}

export interface EnterpriseRow {
  enterprise_id: string;
  district: string | null;
  state: string | null;
}

export interface ScoreRow {
  enterprise_id: string;
  roadmap_action_1: string | null;
  action_1_uplift_pts: Num;
  action_1_effort: string | null;
}

export interface HotelReportRows {
  client: ClientRow;
  summary: ClientSummaryRow | null;
  suppliers: SupplierLinkRow[];
  categories: CategorySpendRow[];
  orders: OrderRow[];
  confidence: ConfidenceRow[];
  assessments: AssessmentRow[];
  enterprises: EnterpriseRow[];
  scores: ScoreRow[];
}

// ─── Pure helpers ────────────────────────────────────────────────────────────

const round = (value: number, places: number) => Number(value.toFixed(places));

/** Average of the values that exist, or null when none do. */
export function averageOf(values: (number | null)[], places = 1): number | null {
  const present = values.filter((v): v is number => v !== null);
  return present.length > 0 ? round(present.reduce((a, b) => a + b, 0) / present.length, places) : null;
}

/** Sum of the values that exist, or null when none do. */
export function sumOf(values: (number | null)[]): number | null {
  const present = values.filter((v): v is number => v !== null);
  return present.length > 0 ? present.reduce((a, b) => a + b, 0) : null;
}

/**
 * Confidence rows are keyed by a short supplier name ("UKHI" for "UKHI India Private Limited").
 * Same rule as the dashboard: exact match first, else one name contains the other.
 */
export function confidenceFor(name: string, rows: ConfidenceRow[]): number | null {
  const key = name.trim().toLowerCase();
  if (!key) return null;
  const named = rows.filter((c) => c.supplier?.trim());
  const row =
    named.find((c) => c.supplier?.trim().toLowerCase() === key) ??
    named.find((c) => {
      const other = (c.supplier ?? "").trim().toLowerCase();
      return key.includes(other) || other.includes(key);
    });
  return row ? toNumberOrNull(row.confidence_pct) : null;
}

function formatOrderDate(value: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

const SUB_CRITERIA: { pillar: "E" | "S" | "G" | "C"; code: string; name: string; column: string }[] = [
  { pillar: "E", code: "E1", name: "Carbon Impact", column: "avg_e1_carbon_auto" },
  { pillar: "E", code: "E2", name: "Material Sustainability", column: "avg_e2_material_pct_auto" },
  { pillar: "E", code: "E3", name: "Circularity", column: "avg_e3_circularity_auto" },
  { pillar: "E", code: "E4", name: "Water Management", column: "avg_e4_water_auto" },
  { pillar: "E", code: "E5", name: "Pollution Control", column: "avg_e5_pollution_auto" },
  { pillar: "E", code: "E6", name: "Packaging", column: "avg_e6_packaging_auto" },
  { pillar: "S", code: "S1", name: "Employment & Livelihood Impact", column: "avg_s1_employment_auto" },
  { pillar: "S", code: "S2", name: "Gender Inclusion", column: "avg_s2_gender_auto" },
  { pillar: "S", code: "S3", name: "Working Conditions & Fair Wages", column: "avg_s3_wages_auto" },
  { pillar: "S", code: "S4", name: "Health, Safety & Wellbeing", column: "avg_s4_health_auto" },
  { pillar: "G", code: "G1", name: "Legal & Regulatory Compliance", column: "avg_g1_legal_auto" },
  { pillar: "G", code: "G2", name: "Business Ethics & Honest Dealing", column: "avg_g2_ethics_auto" },
  { pillar: "G", code: "G3", name: "Responsible Sourcing Basics", column: "avg_g3_sourcing_auto" },
  { pillar: "C", code: "C1", name: "Craft Authenticity & Process Integrity", column: "avg_c1_craft_auth_auto" },
  { pillar: "C", code: "C2", name: "Skill Rarity & GI Status", column: "avg_c2_skill_rarity_auto" },
  { pillar: "C", code: "C3", name: "Climate-Vulnerable Community Context", column: "avg_c3_climatevulnerable_auto" },
];

/** Builds one hotel's report from its rows. Pure: no database access. */
export function buildHotelReport(rows: HotelReportRows): HotelReportData {
  const { client, summary: s } = rows;
  const varnaScore = toNumberOrNull(s?.avg_varna_score);
  const cScore = toNumberOrNull(s?.avg_c_score_craft_only);
  const totalSpend = toNumberOrNull(s?.total_spend_inr_auto);
  const totalOrders = toNumberOrNull(s?.total_orders_auto);
  const co2eAvoidedKg = toNumberOrNull(s?.total_co2e_avoided_kg_auto);
  const treesEquivalent =
    toNumberOrNull(s?.trees_equivalent) ?? (co2eAvoidedKg !== null ? Math.round(co2eAvoidedKg / KG_CO2E_PER_TREE) : null);
  const carKmAvoided =
    toNumberOrNull(s?.car_km_avoided) ?? (co2eAvoidedKg !== null ? Math.round(co2eAvoidedKg * CAR_KM_PER_KG_CO2E) : null);

  const subCriteria: HotelReportData["subCriteria"] = { e: [], s: [], g: [], c: [] };
  for (const c of SUB_CRITERIA) {
    const key = c.pillar.toLowerCase() as "e" | "s" | "g" | "c";
    subCriteria[key].push({ code: c.code, name: c.name, pillar: c.pillar, score: toNumberOrNull(s?.[c.column]) });
  }

  const suppliers: HotelSupplierReportItem[] = rows.suppliers.map((row) => {
    const id = row.enterprise_id ?? "";
    const name = row.enterprise_name_auto || id;
    const assessment = id ? rows.assessments.find((a) => a.enterprise_id === id) : undefined;
    const enterprise = id ? rows.enterprises.find((e) => e.enterprise_id === id) : undefined;
    const score = id ? rows.scores.find((r) => r.enterprise_id === id) : undefined;
    const varna = toNumberOrNull(row.varna_score_auto);
    return {
      enterpriseId: id,
      enterpriseName: name,
      tier: row.tier_auto || assessment?.tier_used_auto || "",
      varnaScore: varna,
      band: row.band_auto || (varna !== null ? scoreBand(varna) : NOT_RATED),
      eScore: toNumberOrNull(row.e_score_auto),
      sScore: toNumberOrNull(row.s_score_auto),
      gScore: toNumberOrNull(row.g_score_auto),
      cScore: toNumberOrNull(row.c_score_auto),
      spend: toNumberOrNull(row.orders_inr_ytd_auto),
      units: toNumberOrNull(row.units_ytd_auto),
      category: row.evaluation_cluster_auto || "",
      confidencePct: confidenceFor(name, rows.confidence),
      womenPercent: toNumberOrNull(assessment?.s2_gender_input_pct_women),
      wageRatio: toNumberOrNull(assessment?.s3_wages_input_wage_ratio),
      city: enterprise?.district || "",
      state: enterprise?.state || "",
      roadmapAction1: score?.roadmap_action_1 || null,
      action1UpliftPts: toNumberOrNull(score?.action_1_uplift_pts),
      action1Effort: score?.action_1_effort || null,
    };
  });

  const womenWorkforcePercent = averageOf(suppliers.map((x) => x.womenPercent), 0);
  const avgWageRatio = averageOf(suppliers.map((x) => x.wageRatio), 2);

  const categorySpend: HotelCategorySpendItem[] = rows.categories
    .filter((r) => r.category_name)
    .map((r) => ({
      categoryName: r.category_name ?? "",
      spend: toNumberOrNull(r.total_spend_inr_auto),
      percentage: toNumberOrNull(r.pct_of_client_total_spend_auto),
      units: toNumberOrNull(r.total_units_auto),
    }));

  const orders: HotelOrderItem[] = rows.orders.map((o) => ({
    orderId: o.order_id || "",
    orderDate: formatOrderDate(o.order_date),
    enterpriseName: o.enterprise_name_auto || o.enterprise_id_auto || "",
    category: o.category_auto || "",
    valueInr: toNumberOrNull(o.order_value_inr_auto),
    units: toNumberOrNull(o.qty_units),
    status: o.order_status || "",
  }));

  const hotelName = client.client_name || client.client_id;
  const band = varnaScore !== null ? scoreBand(varnaScore) : NOT_RATED;

  return {
    client: {
      clientId: client.client_id,
      clientName: hotelName,
      propertyType: client.property_type || "",
      city: client.city || "",
      country: client.country || "",
      parentGroup: client.parent_group || null,
      logoPath: client.logo_path || null,
      reportingPeriod: s?.reporting_period || null,
    },
    summary: {
      varnaScore,
      band,
      eScore: toNumberOrNull(s?.avg_e_score),
      sScore: toNumberOrNull(s?.avg_s_score),
      gScore: toNumberOrNull(s?.avg_g_score),
      cScore,
      totalSpend,
      totalOrders,
      totalUnits: toNumberOrNull(s?.total_units_auto),
      co2eAvoidedKg,
      treesEquivalent,
      carKmAvoided,
      activeSuppliersCount: suppliers.length,
      womenWorkforcePercent,
      avgWageRatio,
    },
    subCriteria,
    categorySpend,
    suppliers,
    orders,
    executiveSummary: executiveSummary(hotelName, band, varnaScore, totalSpend, totalOrders, suppliers, co2eAvoidedKg, treesEquivalent, womenWorkforcePercent, avgWageRatio),
  };
}

/** A plain summary made only of the facts that exist; sentences without data are left out. */
function executiveSummary(
  hotelName: string,
  band: string,
  varnaScore: number | null,
  totalSpend: number | null,
  totalOrders: number | null,
  suppliers: HotelSupplierReportItem[],
  co2eAvoidedKg: number | null,
  treesEquivalent: number | null,
  womenPercent: number | null,
  wageRatio: number | null,
): string {
  const parts: string[] = [];
  parts.push(
    varnaScore !== null
      ? `${hotelName} has a Varna Score of ${varnaScore.toFixed(1)}/100 ("${band}" band).`
      : `${hotelName} has no Varna Score yet.`,
  );
  const activity: string[] = [];
  if (totalSpend !== null) activity.push(`Rs ${(totalSpend / 100000).toFixed(2)} lakh of procurement`);
  if (totalOrders !== null) activity.push(`${totalOrders} orders`);
  if (suppliers.length > 0) activity.push(`${suppliers.length} partner enterprises`);
  if (activity.length > 0) parts.push(`This report covers ${activity.join(", ")}.`);
  if (co2eAvoidedKg !== null) {
    parts.push(
      `Estimated CO2e avoided: ${co2eAvoidedKg.toLocaleString("en-IN")} kg` +
        (treesEquivalent !== null ? ` (about ${treesEquivalent} mature trees a year).` : "."),
    );
  }
  if (womenPercent !== null) parts.push(`Women make up ${womenPercent}% of partner workforces on average.`);
  if (wageRatio !== null) parts.push(`Average wage is ${wageRatio}× the statutory minimum.`);
  const rated = suppliers.filter((x): x is HotelSupplierReportItem & { varnaScore: number } => x.varnaScore !== null);
  if (rated.length > 0) {
    const top = rated.reduce((best, x) => (x.varnaScore > best.varnaScore ? x : best));
    parts.push(`Highest-scoring partner: ${top.enterpriseName} (${top.varnaScore}/100).`);
  }
  return parts.join(" ");
}

/** Rolls hotel reports up to a group. Pure: no database access. */
export function buildGroupReport(parentGroup: string, hotels: HotelReportData[]): GroupRollupData {
  const sorted = [...hotels].sort((a, b) => (b.summary.varnaScore ?? -1) - (a.summary.varnaScore ?? -1));
  const pick = (f: (h: HotelReportData) => number | null) => sorted.map(f);
  return {
    parentGroup,
    totalProperties: sorted.length,
    totalSpend: sumOf(pick((h) => h.summary.totalSpend)),
    totalOrders: sumOf(pick((h) => h.summary.totalOrders)),
    totalCo2eAvoidedKg: sumOf(pick((h) => h.summary.co2eAvoidedKg)),
    treesEquivalent: sumOf(pick((h) => h.summary.treesEquivalent)),
    avgVarnaScore: averageOf(pick((h) => h.summary.varnaScore)),
    avgE: averageOf(pick((h) => h.summary.eScore)),
    avgS: averageOf(pick((h) => h.summary.sScore)),
    avgG: averageOf(pick((h) => h.summary.gScore)),
    avgC: averageOf(pick((h) => h.summary.cScore)),
    hotels: sorted,
  };
}

// ─── Database access ─────────────────────────────────────────────────────────

/**
 * Reads one hotel's rows and builds its report; null when the hotel doesn't exist.
 * The caller must already have checked that the user may see `clientId`.
 */
export async function fetchHotelReportData(supabase: SupabaseClient, clientId: string): Promise<HotelReportData | null> {
  const [client, summary, suppliers, categories, orders] = await Promise.all([
    supabase
      .from("client_master")
      .select("client_id, client_name, property_type, city, country, parent_group, logo_path")
      .eq("client_id", clientId)
      .maybeSingle<ClientRow>(),
    supabase.from("client_summary").select("*").eq("client_id", clientId).maybeSingle<ClientSummaryRow>(),
    supabase
      .from("supplier_detail_by_client")
      .select("*")
      .eq("client_id", clientId)
      .overrideTypes<SupplierLinkRow[], { merge: false }>(),
    supabase
      .from("category_spend_by_client")
      .select("*")
      .eq("client_id", clientId)
      .overrideTypes<CategorySpendRow[], { merge: false }>(),
    supabase.from("order_register").select("*").eq("client_id", clientId).overrideTypes<OrderRow[], { merge: false }>(),
  ]);
  for (const [table, result] of Object.entries({ client, summary, suppliers, categories, orders })) {
    if (result.error) console.error(`[report] ${table} read failed:`, result.error.message);
  }
  if (!client.data) return null;

  // Supplier facts, only for this hotel's own suppliers
  const supplierRows = suppliers.data ?? [];
  const ids = supplierRows.map((r) => r.enterprise_id).filter((id): id is string => Boolean(id));
  const none = { data: [], error: null };
  const [confidence, assessments, enterprises, scores] = await Promise.all([
    // Supplier-level table keyed by short names; only rows matching this hotel's suppliers are used
    supplierRows.length > 0
      ? supabase.from("confidence_summary").select("supplier, confidence_pct").overrideTypes<ConfidenceRow[], { merge: false }>()
      : none,
    ids.length > 0
      ? supabase
          .from("assessment_inputs")
          .select("enterprise_id, s2_gender_input_pct_women, s3_wages_input_wage_ratio, tier_used_auto")
          .in("enterprise_id", ids)
          .overrideTypes<AssessmentRow[], { merge: false }>()
      : none,
    ids.length > 0
      ? supabase.from("enterprise_master").select("enterprise_id, district, state").in("enterprise_id", ids).overrideTypes<EnterpriseRow[], { merge: false }>()
      : none,
    ids.length > 0
      ? supabase
          .from("scores_summary")
          .select("enterprise_id, roadmap_action_1, action_1_uplift_pts, action_1_effort")
          .in("enterprise_id", ids)
          .overrideTypes<ScoreRow[], { merge: false }>()
      : none,
  ]);
  for (const [table, result] of Object.entries({ confidence, assessments, enterprises, scores })) {
    if (result.error) console.error(`[report] ${table} read failed:`, result.error.message);
  }

  return buildHotelReport({
    client: client.data,
    summary: summary.data,
    suppliers: supplierRows,
    categories: categories.data ?? [],
    orders: orders.data ?? [],
    confidence: confidence.data ?? [],
    assessments: assessments.data ?? [],
    enterprises: enterprises.data ?? [],
    scores: scores.data ?? [],
  });
}

/** All of one group's hotels, loaded in parallel. No fallback to other groups. */
export async function fetchGroupReportData(supabase: SupabaseClient, parentGroup: string): Promise<GroupRollupData> {
  const { data, error } = await supabase
    .from("client_master")
    .select("client_id")
    .eq("parent_group", parentGroup)
    .overrideTypes<{ client_id: string }[], { merge: false }>();
  if (error) console.error("[report] client_master read failed:", error.message);

  const reports = await Promise.all((data ?? []).map((c) => fetchHotelReportData(supabase, c.client_id)));
  return buildGroupReport(parentGroup, reports.filter((r): r is HotelReportData => r !== null));
}
