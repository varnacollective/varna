// Helpers for showing database values on the dashboards without inventing any.

export const NO_DATA = "No data yet";

/** A database value as a number, or `null` when it is missing or not a number. */
export function toNumberOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** The hotel totals read from a `client_summary` row (missing row or column → null). */
export function summaryTotals(row: Record<string, unknown> | null | undefined) {
  return {
    totalSpend: toNumberOrNull(row?.total_spend_inr_auto),
    totalOrders: toNumberOrNull(row?.total_orders_auto),
    avgVarnaScore: toNumberOrNull(row?.avg_varna_score),
    avgEScore: toNumberOrNull(row?.avg_e_score),
    avgSScore: toNumberOrNull(row?.avg_s_score),
    avgGScore: toNumberOrNull(row?.avg_g_score),
    totalCO2eAvoidedKg: toNumberOrNull(row?.total_co2e_avoided_kg_auto),
    totalArtisansSupported: toNumberOrNull(row?.total_artisans_supported),
  };
}
