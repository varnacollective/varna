import { describe, expect, it, vi } from "vitest";
import {
  NOT_RATED,
  averageOf,
  buildGroupReport,
  buildHotelReport,
  confidenceFor,
  fetchGroupReportData,
  sumOf,
  type ClientSummaryRow,
  type HotelReportRows,
  type SupplierLinkRow,
} from "@/lib/group-reports-data";

const client = { client_id: "H1", client_name: "Hotel One", property_type: null, city: null, country: null, parent_group: "Group A", logo_path: null };

const emptyRows: HotelReportRows = {
  client,
  summary: null,
  suppliers: [],
  categories: [],
  orders: [],
  confidence: [],
  assessments: [],
  enterprises: [],
  scores: [],
};

const supplier = (over: Partial<SupplierLinkRow>): SupplierLinkRow => ({
  enterprise_id: "S1",
  enterprise_name_auto: "Supplier One Pvt Ltd",
  tier_auto: null,
  varna_score_auto: null,
  band_auto: null,
  e_score_auto: null,
  s_score_auto: null,
  g_score_auto: null,
  c_score_auto: null,
  orders_inr_ytd_auto: null,
  units_ytd_auto: null,
  evaluation_cluster_auto: null,
  ...over,
});

describe("buildHotelReport", () => {
  it("keeps every missing value null, with no demo defaults", () => {
    const report = buildHotelReport(emptyRows);
    const s = report.summary;
    for (const key of ["varnaScore", "eScore", "sScore", "gScore", "totalSpend", "totalOrders", "co2eAvoidedKg", "treesEquivalent", "carKmAvoided", "womenWorkforcePercent", "avgWageRatio"] as const) {
      expect(s[key]).toBeNull();
    }
    expect(s.band).toBe(NOT_RATED);
    expect(report.client).toMatchObject({ city: "", country: "", propertyType: "", reportingPeriod: null });
    expect(report.orders).toEqual([]);
    expect(report.subCriteria.e.every((c) => c.score === null)).toBe(true);
    expect(report.executiveSummary).toBe("Hotel One has no Varna Score yet.");
  });

  it("uses the hotel's rows and only this hotel's supplier facts", () => {
    const summary = { avg_varna_score: "64.8", total_spend_inr_auto: 366000, total_co2e_avoided_kg_auto: 2200, avg_e1_carbon_auto: 30 } as unknown as ClientSummaryRow;
    const report = buildHotelReport({
      ...emptyRows,
      summary,
      suppliers: [supplier({ varna_score_auto: 70, orders_inr_ytd_auto: 1000 }), supplier({ enterprise_id: "S2", enterprise_name_auto: "Two" })],
      assessments: [
        { enterprise_id: "S1", s2_gender_input_pct_women: 40, s3_wages_input_wage_ratio: 1.2, tier_used_auto: "Small" },
        { enterprise_id: "OTHER", s2_gender_input_pct_women: 99, s3_wages_input_wage_ratio: 9, tier_used_auto: "Medium" },
      ],
      enterprises: [{ enterprise_id: "S1", district: "Pune", state: "Maharashtra" }],
      confidence: [{ supplier: "Supplier One", confidence_pct: 63 }],
      scores: [{ enterprise_id: "S1", roadmap_action_1: "Upload certificate", action_1_uplift_pts: 5, action_1_effort: "Low" }],
    });

    expect(report.summary).toMatchObject({ varnaScore: 64.8, band: "Emerging", totalSpend: 366000, treesEquivalent: 100, carKmAvoided: 9020 });
    expect(report.summary.womenWorkforcePercent).toBe(40); // the other enterprise's 99% is not used
    expect(report.summary.avgWageRatio).toBe(1.2);
    expect(report.subCriteria.e[0]).toMatchObject({ code: "E1", score: 30 });
    expect(report.suppliers[0]).toMatchObject({ tier: "Small", city: "Pune", confidencePct: 63, varnaScore: 70, band: "Advanced", roadmapAction1: "Upload certificate" });
    expect(report.suppliers[1]).toMatchObject({ tier: "", city: "", confidencePct: null, womenPercent: null, varnaScore: null, band: NOT_RATED, roadmapAction1: null });
  });
});

describe("confidenceFor", () => {
  it("prefers an exact name, then a contained one, else null", () => {
    const rows = [
      { supplier: "UKHI", confidence_pct: 63 },
      { supplier: "UKHI India Private Limited", confidence_pct: 70 },
    ];
    expect(confidenceFor("UKHI India Private Limited", rows)).toBe(70);
    expect(confidenceFor("ukhi india", rows)).toBe(63);
    expect(confidenceFor("Kheoni", rows)).toBeNull();
    expect(confidenceFor("", rows)).toBeNull();
  });
});

describe("buildGroupReport", () => {
  it("sums and averages only what exists, sorted by score", () => {
    const a = buildHotelReport({ ...emptyRows, summary: { avg_varna_score: 50, total_spend_inr_auto: 100 } as unknown as ClientSummaryRow });
    const b = buildHotelReport({ ...emptyRows, client: { ...client, client_id: "H2" }, summary: { avg_varna_score: 70 } as unknown as ClientSummaryRow });
    const c = buildHotelReport({ ...emptyRows, client: { ...client, client_id: "H3" } });
    const group = buildGroupReport("Group A", [a, c, b]);
    expect(group.hotels.map((h) => h.client.clientId)).toEqual(["H2", "H1", "H3"]);
    expect(group).toMatchObject({ parentGroup: "Group A", totalProperties: 3, totalSpend: 100, avgVarnaScore: 60, totalCo2eAvoidedKg: null, avgE: null });
  });

  it("is empty and null with no hotels", () => {
    expect(buildGroupReport("Group A", [])).toMatchObject({ totalProperties: 0, totalSpend: null, avgVarnaScore: null });
  });
});

describe("averageOf / sumOf", () => {
  it("ignore missing values and return null when there are none", () => {
    expect(averageOf([1, null, 2], 1)).toBe(1.5);
    expect(sumOf([null, 3])).toBe(3);
    expect(averageOf([null])).toBeNull();
    expect(sumOf([])).toBeNull();
  });
});

describe("fetchGroupReportData", () => {
  it("reads only the given group's hotels (no fallback to other groups)", async () => {
    const eq = vi.fn().mockReturnValue({ overrideTypes: () => Promise.resolve({ data: [], error: null }) });
    const not = vi.fn();
    const supabase = { from: vi.fn().mockReturnValue({ select: () => ({ eq, not }) }) };
    const data = await fetchGroupReportData(supabase as never, "Group A");
    expect(eq).toHaveBeenCalledWith("parent_group", "Group A");
    expect(not).not.toHaveBeenCalled();
    expect(data.hotels).toEqual([]);
  });
});
