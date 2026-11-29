import React from "react";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import GroupReportsClient, { type HotelReportListItem, type GroupReportsSummary } from "./GroupReportsClient";
import { scoreBand } from "@/lib/group-reports-data";
import { NO_DATA } from "@/lib/dashboard-values";
import { loadGroupDashboard, sumOrNull } from "@/lib/dashboard/load-group-dashboard";

export default async function GroupReportsPage() {
  const session = await getSession();
  if (!session) redirect("/");

  // Only the signed-in group's hotels (no fallback to other groups' hotels).
  const { summary, hotels: groupHotels } = await loadGroupDashboard(session.parentGroup);

  const hotels: HotelReportListItem[] = groupHotels.map((h) => ({
    clientId: h.clientId,
    clientName: h.clientName,
    propertyType: h.propertyType,
    city: h.city,
    country: h.country,
    varnaScore: h.varnaScore,
    band: h.varnaScore !== null ? scoreBand(h.varnaScore) : NO_DATA,
    eScore: h.eScore,
    sScore: h.sScore,
    gScore: h.gScore,
    cScore: h.cScore,
    totalSpend: h.totalSpend,
    totalOrders: h.totalOrders,
    co2eAvoidedKg: h.co2eAvoidedKg,
    treesEquivalent: h.treesEquivalent,
    activeSuppliersCount: h.activeSuppliers,
    hasActivity: (h.totalSpend ?? 0) > 0 || (h.totalOrders ?? 0) > 0 || (h.activeSuppliers ?? 0) > 0,
  }));

  // Hotel-level average, as before (the dashboard's group score averages supplier rows instead)
  const scores = hotels.map((h) => h.varnaScore).filter((s): s is number => s !== null);
  const avgVarnaScore = scores.length > 0 ? Number((scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(1)) : null;

  const groupSummary: GroupReportsSummary = {
    parentGroup: summary.parentGroup,
    totalProperties: hotels.length,
    totalSpend: summary.totalSpend,
    totalOrders: sumOrNull(hotels.map((h) => h.totalOrders)),
    totalCo2eAvoidedKg: summary.totalCo2eAvoidedKg,
    treesEquivalent: summary.treesEquivalent,
    avgVarnaScore,
    avgBand: avgVarnaScore !== null ? scoreBand(avgVarnaScore) : NO_DATA,
  };

  return <GroupReportsClient summary={groupSummary} hotels={hotels} />;
}
