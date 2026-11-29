import { NextRequest, NextResponse } from "next/server";
import { renderToBuffer, type DocumentProps } from "@react-pdf/renderer";
import React from "react";
import path from "path";
import fs from "fs";
import { getSession } from "@/lib/session";
import { targetFor } from "@/lib/auth/client-access";
import { createClient } from "@/utils/supabase/server";
import VarnaReportPDF, { type ReportDataPayload } from "@/components/PDF/VarnaReportPDF";
import { fetchHotelReportData, type HotelReportData } from "@/lib/group-reports-data";

/** The dashboard shows US dollars at this fixed rate. */
const INR_PER_USD = 83;
const toUsd = (inr: number | null) => (inr === null ? null : Math.round(inr / INR_PER_USD));

/** The hotel's logo as a file the PDF renderer can read, if it is one of the app's own images. */
function logoFile(logoPath: string | null): string | undefined {
  if (!logoPath || !logoPath.startsWith("/")) return undefined;
  const publicDir = path.join(process.cwd(), "public");
  const file = path.normalize(path.join(publicDir, logoPath));
  return file.startsWith(publicDir + path.sep) && fs.existsSync(file) ? file : undefined;
}

/** Maps the shared hotel report to what the hotel PDF draws; values stay null when missing. */
function toPayload(report: HotelReportData, reportingPeriod: string | null): ReportDataPayload {
  const { client, summary } = report;
  return {
    client: {
      clientId: client.clientId,
      clientName: client.clientName,
      industry: client.propertyType,
      city: client.city,
      country: client.country,
      reportingPeriod,
      logoPath: logoFile(client.logoPath),
    },
    summary: {
      totalSpendUsd: toUsd(summary.totalSpend),
      rawSpendInr: summary.totalSpend,
      totalOrders: summary.totalOrders,
      totalUnits: summary.totalUnits,
      varnaScore: summary.varnaScore,
      band: summary.band,
      eScore: summary.eScore,
      sScore: summary.sScore,
      gScore: summary.gScore,
      co2eAvoidedKg: summary.co2eAvoidedKg,
      treesEquivalent: summary.treesEquivalent,
      womenWorkforcePercent: summary.womenWorkforcePercent,
      wageRatio: summary.avgWageRatio,
      totalPartnersCount: summary.activeSuppliersCount,
    },
    categorySpend: report.categorySpend.map((c) => ({
      categoryName: c.categoryName,
      spendInr: c.spend,
      spendUsd: toUsd(c.spend),
      percentage: c.percentage,
      units: c.units,
    })),
    partners: report.suppliers.map((s) => ({
      enterpriseId: s.enterpriseId,
      enterpriseName: s.enterpriseName,
      city: s.city,
      state: s.state,
      tier: s.tier,
      varnaScore: s.varnaScore,
      band: s.band,
      eScore: s.eScore,
      sScore: s.sScore,
      gScore: s.gScore,
      confidencePct: s.confidencePct,
      spendUsd: toUsd(s.spend),
      womenPercent: s.womenPercent,
      wageRatio: s.wageRatio,
      roadmapAction1: s.roadmapAction1,
      action1UpliftPts: s.action1UpliftPts,
      action1Effort: s.action1Effort,
    })),
    orders: report.orders.map((o) => ({
      orderId: o.orderId,
      orderDate: o.orderDate,
      enterpriseName: o.enterpriseName,
      category: o.category,
      valueUsd: toUsd(o.valueInr),
      units: o.units,
      status: o.status,
    })),
    subCriteria: report.subCriteria,
    executiveSummary: report.executiveSummary,
    reportDate: new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" }),
  };
}

export async function GET(request: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const startDate = searchParams.get("startDate");
  const endDate = searchParams.get("endDate");
  const rangeLabel = searchParams.get("rangeLabel");

  // A hotel exports itself, a group its hotels, a superadmin any hotel.
  const target = await targetFor(session, searchParams.get("clientId"));
  if (target.type !== "client") {
    return NextResponse.json({ error: "Report not found." }, { status: 404 });
  }

  try {
    const supabase = await createClient();
    const report = await fetchHotelReportData(supabase, target.clientId);
    if (!report) {
      return NextResponse.json({ error: "Report not found." }, { status: 404 });
    }

    let reportingPeriod = report.client.reportingPeriod;
    if (rangeLabel && rangeLabel !== "All Time") reportingPeriod = rangeLabel;
    else if (startDate && endDate) reportingPeriod = `${startDate} to ${endDate}`;

    const element = React.createElement(VarnaReportPDF, { data: toPayload(report, reportingPeriod) });
    // VarnaReportPDF renders a <Document>; the renderer types only accept a Document element
    const buffer = await renderToBuffer(element as unknown as React.ReactElement<DocumentProps>);

    const slug = report.client.clientName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    const filename = `varna-esg-report-${slug}-${new Date().toISOString().slice(0, 10)}.pdf`;

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Content-Length": buffer.byteLength.toString(),
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    console.error("[Client Report PDF] Export failed:", err);
    return NextResponse.json({ error: "PDF generation failed" }, { status: 500 });
  }
}
