import { describe, expect, it } from "vitest";
import { summaryTotals, toNumberOrNull } from "@/lib/dashboard-values";

describe("toNumberOrNull", () => {
  it("keeps real numbers, including zero", () => {
    expect(toNumberOrNull(42.5)).toBe(42.5);
    expect(toNumberOrNull(0)).toBe(0);
    expect(toNumberOrNull("313150")).toBe(313150);
  });

  it("returns null for missing or non-numeric values, never a default", () => {
    expect(toNumberOrNull(null)).toBeNull();
    expect(toNumberOrNull(undefined)).toBeNull();
    expect(toNumberOrNull("")).toBeNull();
    expect(toNumberOrNull("n/a")).toBeNull();
    expect(toNumberOrNull(Number.NaN)).toBeNull();
  });
});

describe("summaryTotals", () => {
  it("is all null when the hotel has no client_summary row", () => {
    expect(Object.values(summaryTotals(null)).every((v) => v === null)).toBe(true);
    expect(Object.values(summaryTotals(undefined)).every((v) => v === null)).toBe(true);
  });

  it("reads each column and leaves missing ones null", () => {
    const totals = summaryTotals({ total_spend_inr_auto: "1000", avg_varna_score: 61.2, total_orders_auto: 0 });
    expect(totals.totalSpend).toBe(1000);
    expect(totals.avgVarnaScore).toBe(61.2);
    expect(totals.totalOrders).toBe(0);
    expect(totals.avgEScore).toBeNull();
    expect(totals.totalCO2eAvoidedKg).toBeNull();
  });
});
