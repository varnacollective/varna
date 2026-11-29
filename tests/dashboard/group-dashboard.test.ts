import { describe, expect, it, vi } from "vitest";

vi.mock("@/utils/supabase/server", () => ({ createClient: vi.fn() }));

import {
  averageOrNull,
  buildGroupDashboard,
  loadGroupDashboard,
  spendByBand,
  sumOrNull,
  tierDistribution,
} from "@/lib/dashboard/load-group-dashboard";
import { createClient } from "@/utils/supabase/server";

describe("averageOrNull / sumOrNull", () => {
  it("use only the values that exist", () => {
    expect(averageOrNull([60, null, "70", undefined])).toBe(65);
    expect(sumOrNull([100, null, "50"])).toBe(150);
  });

  it("return null when nothing exists, never a default", () => {
    expect(averageOrNull([])).toBeNull();
    expect(averageOrNull([null, undefined, ""])).toBeNull();
    expect(sumOrNull([null])).toBeNull();
  });
});

describe("buildGroupDashboard", () => {
  it("is empty and null for a group with no rows", () => {
    const data = buildGroupDashboard("Group A", [], [], []);
    expect(data.hotels).toEqual([]);
    expect(data.spendByBand).toEqual([]);
    expect(data.tierDistribution).toEqual([]);
    expect(data.uniqueSuppliersCount).toBe(0);
    const { summary } = data;
    expect(summary.noProperties).toBe(0);
    for (const key of ["totalSpend", "avgVarnaScore", "avgE", "totalCo2eAvoidedKg", "carKmAvoided", "spendAtRisk", "hotelsAboveGroupAvg"] as const) {
      expect(summary[key]).toBeNull();
    }
    expect(Object.values(summary.subCriteria).every((v) => v === null)).toBe(true);
  });

  it("builds hotels and totals from the rows, keeping missing values null", () => {
    const clients = [{ client_id: "H1", client_name: "Hotel One", city: "Goa", country: "India", property_type: "Resort" }];
    const summaries = [
      { client_id: "H1", avg_varna_score: 72, total_spend_inr_auto: 500000 },
      { client_id: "H2", client_name_auto: "Hotel Two", avg_varna_score: null, total_spend_inr_auto: null },
    ];
    const details = [
      { enterprise_id: "S1", varna_score_auto: 70, band_auto: "Advanced", tier_auto: "Small", orders_inr_ytd_auto: 300000 },
      { enterprise_id: "S2", varna_score_auto: 40, band_auto: "Foundational", tier_auto: "Small", orders_inr_ytd_auto: 100000 },
    ];

    const { summary, hotels, uniqueSuppliersCount } = buildGroupDashboard("Group A", clients, summaries, details);

    expect(hotels.map((h) => h.clientName)).toEqual(["Hotel One", "Hotel Two"]);
    expect(hotels[0]).toMatchObject({ city: "Goa", varnaScore: 72, totalSpend: 500000, co2eKg: null });
    expect(hotels[1]).toMatchObject({ varnaScore: null, totalSpend: null, city: "" });
    expect(summary.totalSpend).toBe(500000);
    expect(summary.avgVarnaScore).toBe(55);
    expect(summary.hotelsAboveGroupAvg).toBe(1);
    expect(summary.spendAtRisk).toBe(100000);
    expect(summary.spendAtRiskPct).toBe(20);
    expect(summary.totalCo2eAvoidedKg).toBeNull();
    expect(uniqueSuppliersCount).toBe(2);
  });
});

describe("spendByBand / tierDistribution", () => {
  it("come from the supplier rows", () => {
    const rows = [
      { enterprise_id: "A", band_auto: "Advanced", tier_auto: "Micro A", orders_inr_ytd_auto: 300 },
      { enterprise_id: "A", band_auto: "Advanced", tier_auto: "Micro A", orders_inr_ytd_auto: 100 },
      { enterprise_id: "B", band_auto: "Emerging", tier_auto: "Small", orders_inr_ytd_auto: 100 },
      { enterprise_id: "C", band_auto: null, tier_auto: null, orders_inr_ytd_auto: 999 },
    ];
    expect(spendByBand(rows)).toEqual([
      expect.objectContaining({ band: "Advanced", spend: 400, percentage: 80 }),
      expect.objectContaining({ band: "Emerging", spend: 100, percentage: 20 }),
    ]);
    expect(tierDistribution(rows)).toEqual([
      expect.objectContaining({ tier: "Micro A", count: 1 }),
      expect.objectContaining({ tier: "Small", count: 1 }),
    ]);
  });
});

describe("loadGroupDashboard", () => {
  it("reads nothing without a group (no fallback to another group's data)", async () => {
    const data = await loadGroupDashboard(null);
    expect(createClient).not.toHaveBeenCalled();
    expect(data.hotels).toEqual([]);
    expect(data.summary.avgVarnaScore).toBeNull();
  });
});
