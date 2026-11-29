"use client";

import { useMemo } from "react";
import type { DashboardData } from "@/lib/dashboard-types";
import { useDateRange } from "@/context/DateRangeContext";
import TopBarV2 from "./TopBarV2";
import WelcomeCardV2 from "./WelcomeCardV2";
import KpiRowV2 from "./KpiRowV2";
import PillarsAndCategoryV2 from "./PillarsAndCategoryV2";
import CarbonAndTiersV2 from "./CarbonAndTiersV2";
import SocialImpactV2 from "./SocialImpactV2";
import FooterDisclaimerV2 from "./FooterDisclaimerV2";

interface ClientOverviewV2Props {
  data: DashboardData;
}

export default function ClientOverviewV2({ data }: ClientOverviewV2Props) {
  const { state: dateState } = useDateRange();
  const { client, summary, categorySpend, products, tierDistribution, supplierImpactData } = data;

  const isPeriodFiltered = Boolean(dateState.startDate || dateState.endDate);

  // Real order rows (order_register) within the chosen period; null when no period is chosen.
  const filteredOrders = useMemo(() => {
    if (!isPeriodFiltered) return null;
    const start = dateState.startDate ? new Date(dateState.startDate + "T00:00:00") : null;
    const end = dateState.endDate ? new Date(dateState.endDate + "T23:59:59") : null;

    return (data.orderRegister ?? [])
      .map((row) => ({
        orderDate: row.order_date ? new Date(row.order_date) : null,
        orderValue: Number(row.order_value_inr_auto) || 0,
        category: (row.category_auto as string | null) || null,
      }))
      .filter((order) => {
        if (!order.orderDate || isNaN(order.orderDate.getTime())) return false;
        if (start && order.orderDate < start) return false;
        if (end && order.orderDate > end) return false;
        return true;
      });
  }, [isPeriodFiltered, dateState.startDate, dateState.endDate, data.orderRegister]);

  const currentTotalOrders = filteredOrders ? filteredOrders.length : summary.totalOrders;
  const currentTotalSpend = filteredOrders
    ? filteredOrders.reduce((acc, o) => acc + o.orderValue, 0)
    : summary.totalSpend;

  // Category spend for the period, grouped from the real order rows
  const currentCategorySpend = useMemo(() => {
    if (!filteredOrders) return categorySpend;
    const byCategory = new Map<string, { spend: number; orders: number }>();
    filteredOrders.forEach((order) => {
      if (!order.category) return;
      const stats = byCategory.get(order.category) ?? { spend: 0, orders: 0 };
      stats.spend += order.orderValue;
      stats.orders += 1;
      byCategory.set(order.category, stats);
    });
    return Array.from(byCategory, ([name, stats]) => ({
      clientId: client.clientId,
      categoryName: name,
      category_name: name,
      totalSpend: stats.spend,
      total_spend: stats.spend,
      totalOrders: stats.orders,
      avgVarnaScore: 0,
    }));
  }, [filteredOrders, categorySpend, client.clientId]);

  // CO₂e avoided can't be split by date (it isn't stored per order), so a period shows "No data yet".
  const currentCO2eAvoidedKg = isPeriodFiltered ? null : summary.totalCO2eAvoidedKg;

  // Portfolio average wage ratio across partners that reported one; null when none did.
  const avgWageRatio = useMemo(() => {
    const valid = (supplierImpactData ?? []).filter((s) => typeof s.wageRatio === "number" && s.wageRatio > 0);
    if (valid.length === 0) return null;
    return Math.round((valid.reduce((acc, s) => acc + s.wageRatio, 0) / valid.length) * 100) / 100;
  }, [supplierImpactData]);

  // D06 Single authoritative portfolio score description
  const varnaScoreData =
    summary.avgVarnaScore !== null
      ? {
          score: summary.avgVarnaScore,
          eScore: summary.avgEScore ?? 0,
          sScore: summary.avgSScore ?? 0,
          gScore: summary.avgGScore ?? 0,
          cScore: summary.avgCScore ?? 0,
          supplierName: "Simple arithmetic average across your active purchasing partners",
        }
      : null;

  const ratingBand =
    summary.avgVarnaScore === null
      ? null
      : summary.avgVarnaScore >= 85 ? "Leader band" : summary.avgVarnaScore >= 70 ? "Advanced band" : "Emerging band";

  return (
    <div className="client-overview-v2 w-full max-w-[1760px] mx-auto space-y-6 pb-32">
      {/* 1. Top Bar (W1) */}
      <TopBarV2
        clientName={client.clientName}
        industry={client.industry}
        logoPath={client.logoPath}
        dashboardData={data}
        clientDetails={{
          "Industry Sector": client.industry,
          "Location": client.city && client.state ? `${client.city}, ${client.state}` : client.city || client.state,
          "Status": client.status || "Active",
          "Onboarding Date": client.onboardingDate,
          "Active Partners": summary?.totalSuppliers ? `${summary.totalSuppliers} Verified Enterprises` : undefined,
          "Total Spend": summary?.totalSpend ? `$${Math.round(summary.totalSpend / 83).toLocaleString('en-US')}` : undefined,
        }}
      />

      {/* 2. Welcome & Hero Banner (W2, W3 & D6) */}
      <WelcomeCardV2
        clientName={client.clientName}
        industry={client.industry}
        logoPath={client.logoPath}
        totalSuppliers={summary.totalSuppliers}
        totalOrders={currentTotalOrders}
        ratingBand={ratingBand}
        dashboardData={data}
      />

      {/* 3. KPI Strip & Tagline (W4, W5 & D1) */}
      <KpiRowV2
        totalSpend={currentTotalSpend}
        totalOrders={currentTotalOrders}
        avgVarnaScore={summary.avgVarnaScore}
        totalSuppliers={summary.totalSuppliers}
        varnaScoreData={varnaScoreData}
      />

      {/* 4. Mid Section: Visual + ESG Pillars + Spend by Product (W6, W7, W8 & D2, D3) */}
      <PillarsAndCategoryV2
        eScore={summary.avgEScore}
        sScore={summary.avgSScore}
        gScore={summary.avgGScore}
        cScore={summary.avgCScore}
        pillarBreakdown={summary.pillarBreakdown}
        categorySpend={currentCategorySpend}
        products={products}
        orderRegister={data.orderRegister}
      />

      {/* 5. Carbon Impact + Supplier Tier Distribution (W9, W10 & D4, D5) */}
      <CarbonAndTiersV2
        totalCO2eAvoidedKg={currentCO2eAvoidedKg}
        totalSuppliers={summary.totalSuppliers}
        tierDistribution={tierDistribution}
        suppliers={data.suppliers}
        totalSpend={currentTotalSpend}
      />

      {/* 6. Social Livelihood Impact (W11) */}
      <SocialImpactV2
        artisansSupported={summary.totalArtisansSupported}
        womenWorkforcePercent={summary.womenWorkforcePercent}
        wageRatio={avgWageRatio}
        supplierImpactData={supplierImpactData}
      />

      {/* 7. Footer Disclaimer (W12) */}
      <FooterDisclaimerV2 />
    </div>
  );
}
