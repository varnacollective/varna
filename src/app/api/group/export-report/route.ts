import { NextRequest, NextResponse } from "next/server";
import { renderToBuffer } from "@react-pdf/renderer";
import React from "react";
import { getSession } from "@/lib/session";
import { targetFor } from "@/lib/auth/client-access";
import { createClient } from "@/utils/supabase/server";
import GroupReportPDFDocument from "@/components/PDF/GroupReportPDFDocument";
import { fetchHotelReportData, fetchGroupReportData } from "@/lib/group-reports-data";

export async function GET(request: NextRequest) {
  const session = await getSession();
  if (!session || (session.role !== "group" && session.role !== "superadmin")) {
    return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const queryClientId = searchParams.get("clientId");
  const isAllHotels = searchParams.get("all") === "true";

  const parentGroup = session.parentGroup;

  const supabase = await createClient();

  const reportDate = new Date().toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
  const dateSlug = new Date().toISOString().slice(0, 10);

  try {
    if (isAllHotels || !queryClientId) {
      // ── Generate Consolidated All Hotels Report ──
      // Only the signed-in group's hotels; an account with no group has none
      const groupData = parentGroup ? await fetchGroupReportData(supabase, parentGroup) : null;

      if (!groupData || groupData.hotels.length === 0) {
        return NextResponse.json(
          { error: "No properties found for this portfolio." },
          { status: 404 }
        );
      }

      const element = React.createElement(GroupReportPDFDocument, {
        groupData,
        reportDate,
      });

      const buffer = await renderToBuffer(element as React.ReactElement<any>);
      const groupSlug = groupData.parentGroup.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      const filename = `varna-group-esg-report-${groupSlug}-${dateSlug}.pdf`;

      return new NextResponse(new Uint8Array(buffer), {
        status: 200,
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="${filename}"`,
          "Content-Length": buffer.byteLength.toString(),
          "Cache-Control": "no-store",
        },
      });
    } else {
      // ── Generate Individual Hotel Report ──
      // A group exports only its own hotels; a superadmin any hotel.
      const target = await targetFor(session, queryClientId);
      if (target.type !== "client") {
        return NextResponse.json({ error: "Report not found." }, { status: 404 });
      }
      const targetClientId = target.clientId;
      const hotelData = await fetchHotelReportData(supabase, targetClientId);

      if (!hotelData) {
        return NextResponse.json(
          { error: `Property data not found for client ID ${targetClientId}.` },
          { status: 404 }
        );
      }

      const element = React.createElement(GroupReportPDFDocument, {
        singleHotelData: hotelData,
        reportDate,
      });

      const buffer = await renderToBuffer(element as React.ReactElement<any>);
      const slug = hotelData.client.clientName.toLowerCase().replace(/[^a-z0-9]+/g, "-");
      const filename = `varna-esg-report-${slug}-${dateSlug}.pdf`;

      return new NextResponse(new Uint8Array(buffer), {
        status: 200,
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="${filename}"`,
          "Content-Length": buffer.byteLength.toString(),
          "Cache-Control": "no-store",
        },
      });
    }
  } catch (err) {
    console.error("[Group PDF Export] renderToBuffer error:", err);
    return NextResponse.json(
      { error: "Failed to generate report PDF", detail: String(err) },
      { status: 500 }
    );
  }
}
