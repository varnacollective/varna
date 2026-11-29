import "server-only";
import { createClient } from "@/utils/supabase/server";
import { toNumberOrNull } from "@/lib/dashboard-values";
import type {
  FullGroupDashboardData,
  GroupSubCriteria,
  HotelLeaderboardItem,
  SupplierBandSpend,
  SupplierTierCount,
} from "@/types/group-dashboard";

type Row = Record<string, unknown>;

/** Average of the values that exist, to 1 decimal; null when none do. */
export function averageOrNull(values: unknown[]): number | null {
  const nums = values.map(toNumberOrNull).filter((n): n is number => n !== null);
  if (nums.length === 0) return null;
  return Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 10) / 10;
}

/** Sum of the values that exist; null when none do. */
export function sumOrNull(values: unknown[]): number | null {
  const nums = values.map(toNumberOrNull).filter((n): n is number => n !== null);
  return nums.length === 0 ? null : nums.reduce((a, b) => a + b, 0);
}

const BAND_COLORS: Record<string, string> = {
  "Varna Leader": "#556B55",
  Leader: "#556B55",
  Advanced: "#6F848F",
  Emerging: "#A89C82",
  Foundational: "#B85333",
  "Not Ready": "#7A3F1E",
};

const TIER_COLORS: Record<string, string> = {
  "Micro A": "#556B55",
  "Micro B": "#6F848F",
  Small: "#A89C82",
  Medium: "#7A3F1E",
};

const text = (value: unknown): string => (typeof value === "string" ? value : "");

/** Spend per supplier band, from supplier rows (band_auto, orders_inr_ytd_auto). */
export function spendByBand(details: Row[]): SupplierBandSpend[] {
  const totals = new Map<string, number>();
  for (const row of details) {
    const band = text(row.band_auto);
    const spend = toNumberOrNull(row.orders_inr_ytd_auto);
    if (!band || spend === null) continue;
    totals.set(band, (totals.get(band) ?? 0) + spend);
  }
  const all = Array.from(totals.values()).reduce((a, b) => a + b, 0);
  return Array.from(totals, ([band, spend]) => ({
    band,
    spend,
    percentage: all > 0 ? Math.round((spend / all) * 1000) / 10 : 0,
    color: BAND_COLORS[band] ?? "#6E7781",
  }));
}

/** Number of distinct suppliers per tier (tier_auto). */
export function tierDistribution(details: Row[]): SupplierTierCount[] {
  const byTier = new Map<string, Set<string>>();
  for (const row of details) {
    const tier = text(row.tier_auto);
    const id = text(row.enterprise_id) || text(row.enterprise_name_auto);
    if (!tier || !id) continue;
    if (!byTier.has(tier)) byTier.set(tier, new Set());
    byTier.get(tier)!.add(id);
  }
  const total = Array.from(byTier.values()).reduce((a, s) => a + s.size, 0);
  return Array.from(byTier, ([tier, ids]) => ({
    tier,
    count: ids.size,
    percentage: total > 0 ? Math.round((ids.size / total) * 100) : 0,
    color: TIER_COLORS[tier] ?? "#6E7781",
  }));
}

function subCriteria(details: Row[]): GroupSubCriteria {
  const avg = (field: string) => averageOrNull(details.map((r) => r[field]));
  return {
    e1: avg("e1_carbon_auto"), e2: avg("e2_material_pct_auto"), e3: avg("e3_circularity_auto"),
    e4: avg("e4_water_auto"), e5: avg("e5_pollution_auto"), e6: avg("e6_packaging_auto"),
    s1: avg("s1_employment_auto"), s2: avg("s2_gender_auto"), s3: avg("s3_wages_auto"), s4: avg("s4_health_auto"),
    g1: avg("g1_legal_auto"), g2: avg("g2_ethics_auto"), g3: avg("g3_sourcing_auto"),
    c1: avg("c1_craft_authenticity_auto"), c2: avg("c2_skill_rarity_auto"), c3: avg("c3_climatevulnerable_auto"),
  };
}

/** Builds the group dashboard from plain rows (kept separate from the queries so it can be tested). */
export function buildGroupDashboard(parentGroup: string, clients: Row[], summaries: Row[], details: Row[]): FullGroupDashboardData {
  const clientById = new Map(clients.map((c) => [text(c.client_id), c]));

  const avgVarnaScore = averageOrNull(details.map((r) => r.varna_score_auto));
  const totalSpend = sumOrNull(summaries.map((r) => r.total_spend_inr_auto));
  const hotelScores = summaries.map((s) => toNumberOrNull(s.avg_varna_score));

  const atRiskRows = details.filter((r) => r.band_auto === "Foundational" || r.band_auto === "Not Ready");
  const spendAtRisk = details.length > 0 ? sumOrNull(atRiskRows.map((r) => r.orders_inr_ytd_auto)) ?? 0 : null;

  const hotels: HotelLeaderboardItem[] = summaries
    .map((s) => {
      const master = clientById.get(text(s.client_id)) ?? {};
      return {
        clientId: text(s.client_id),
        clientName: text(s.client_name_auto) || text(master.client_name) || text(s.client_id),
        propertyType: text(master.property_type),
        city: text(master.city),
        country: text(master.country),
        varnaScore: toNumberOrNull(s.avg_varna_score),
        eScore: toNumberOrNull(s.avg_e_score),
        sScore: toNumberOrNull(s.avg_s_score),
        gScore: toNumberOrNull(s.avg_g_score),
        cScore: toNumberOrNull(s.avg_c_score_craft_only),
        totalSpend: toNumberOrNull(s.total_spend_inr_auto),
        totalOrders: toNumberOrNull(s.total_orders_auto),
        totalUnits: toNumberOrNull(s.total_units_auto),
        co2eKg: toNumberOrNull(s.total_co2e_kg_auto),
        co2eAvoidedKg: toNumberOrNull(s.total_co2e_avoided_kg_auto),
        co2ReductionPct: toNumberOrNull(s.co2_reduction_pct_auto),
        carKmAvoided: toNumberOrNull(s.car_km_avoided),
        treesEquivalent: toNumberOrNull(s.trees_equivalent),
        activeSuppliers: toNumberOrNull(s.no_active_suppliers),
        varnaLeaders: toNumberOrNull(s.no_varna_leaders),
      };
    })
    .sort((a, b) => (b.varnaScore ?? -1) - (a.varnaScore ?? -1));

  const uniqueSuppliers = new Set(details.map((r) => text(r.enterprise_id)).filter(Boolean));

  return {
    summary: {
      parentGroup,
      noProperties: summaries.length,
      noActiveSupplierRelationships: details.length,
      totalSpend,
      totalCo2eKg: sumOrNull(summaries.map((r) => r.total_co2e_kg_auto)),
      totalCo2eAvoidedKg: sumOrNull(summaries.map((r) => r.total_co2e_avoided_kg_auto)),
      avgVarnaScore,
      avgE: averageOrNull(details.map((r) => r.e_score_auto)),
      avgS: averageOrNull(details.map((r) => r.s_score_auto)),
      avgG: averageOrNull(details.map((r) => r.g_score_auto)),
      avgC: averageOrNull(details.map((r) => r.c_score_auto)),
      carKmAvoided: sumOrNull(summaries.map((r) => r.car_km_avoided)),
      treesEquivalent: sumOrNull(summaries.map((r) => r.trees_equivalent)),
      totalArtisansSupported: sumOrNull(summaries.map((r) => r.total_artisans_supported)),
      avgCo2ReductionPct: averageOrNull(summaries.map((r) => r.co2_reduction_pct_auto)),
      hotelsAboveGroupAvg: avgVarnaScore === null ? null : hotelScores.filter((s) => s !== null && s > avgVarnaScore).length,
      hotelsNeedingSupport: hotelScores.some((s) => s !== null) ? hotelScores.filter((s) => s !== null && s < 50).length : null,
      spendAtRisk,
      spendAtRiskPct:
        spendAtRisk !== null && totalSpend !== null && totalSpend > 0
          ? Math.round((spendAtRisk / totalSpend) * 1000) / 10
          : null,
      subCriteria: subCriteria(details),
    },
    hotels,
    spendByBand: spendByBand(details),
    tierDistribution: tierDistribution(details),
    uniqueSuppliersCount: uniqueSuppliers.size,
  };
}

/**
 * The signed-in group's dashboard, read from the database. With no group (or no rows)
 * everything is empty or null, so pages show "No data yet".
 */
export async function loadGroupDashboard(parentGroup: string | null | undefined): Promise<FullGroupDashboardData> {
  if (!parentGroup) return buildGroupDashboard("", [], [], []);

  const supabase = await createClient();
  const [clients, summaries, details] = await Promise.all([
    supabase
      .from("client_master")
      .select("client_id, client_name, property_type, city, country, parent_group")
      .eq("parent_group", parentGroup)
      .overrideTypes<Row[], { merge: false }>(),
    supabase.from("client_summary").select("*").eq("parent_group", parentGroup).overrideTypes<Row[], { merge: false }>(),
    supabase
      .from("supplier_detail_by_client")
      .select("*")
      .eq("parent_group", parentGroup)
      .overrideTypes<Row[], { merge: false }>(),
  ]);

  for (const [name, result] of [["client_master", clients], ["client_summary", summaries], ["supplier_detail_by_client", details]] as const) {
    if (result.error) console.error(`Group dashboard: ${name} query failed:`, result.error.message);
  }

  return buildGroupDashboard(parentGroup, clients.data ?? [], summaries.data ?? [], details.data ?? []);
}
