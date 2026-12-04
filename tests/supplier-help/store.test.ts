import { describe, expect, it } from "vitest";
import { monthStart, settingsFromRow } from "@/lib/supplier-help/store";

describe("help store helpers", () => {
  it("starts the budget month on the 1st, UTC", () => {
    expect(monthStart(new Date("2026-12-31T23:59:00Z")).toISOString()).toBe("2026-12-01T00:00:00.000Z");
  });

  it("reads settings, with prices as numbers or not set", () => {
    const s = settingsFromRow({
      ai_enabled: true,
      notify_emails: ["team@example.com"],
      supplier_daily_questions: 20,
      supplier_total_questions: 100,
      max_question_chars: 500,
      supplier_total_usd: "0.25",
      hotel_monthly_usd: "5.00",
      overall_monthly_usd: "20.00",
      input_usd_per_million: "0.3000",
      output_usd_per_million: null,
    });
    expect(s.hotelMonthlyUsd).toBe(5);
    expect(s.supplierTotalUsd).toBe(0.25);
    expect(s.inputUsdPerMillion).toBe(0.3);
    expect(s.outputUsdPerMillion).toBeNull();
  });
});
