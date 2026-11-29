// Helpers for showing database values on the dashboards without inventing any.

export const NO_DATA = "No data yet";

/** A database value as a number, or `null` when it is missing or not a number. */
export function toNumberOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** Rupees as "₹12.3L" (₹ in full below one lakh), or "No data yet". */
export function formatLakhs(amount: number | null | undefined): string {
  if (amount === null || amount === undefined) return NO_DATA;
  if (amount >= 100000) return `₹${(amount / 100000).toFixed(1)}L`;
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(amount);
}

/** A number in Indian grouping, or "No data yet". */
export function formatCount(value: number | null | undefined): string {
  return value === null || value === undefined ? NO_DATA : new Intl.NumberFormat("en-IN").format(value);
}

/** Score band name used on the group pages (Leader 80+, Advanced 70+, Emerging 50+, else Foundational). */
export function groupBand(score: number): "Leader" | "Advanced" | "Emerging" | "Foundational" {
  if (score >= 80) return "Leader";
  if (score >= 70) return "Advanced";
  if (score >= 50) return "Emerging";
  return "Foundational";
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
