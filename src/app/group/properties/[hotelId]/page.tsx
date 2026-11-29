import React from "react";
import Link from "next/link";
import { ArrowLeft, MapPin } from "lucide-react";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { allowedClientId } from "@/lib/auth/client-access";
import ClientOverviewV2 from "@/components/dashboard/v2/ClientOverviewV2";
import { DateRangeProvider } from "@/context/DateRangeContext";
import { loadHotelDashboard } from "@/lib/dashboard/load-hotel-dashboard";

interface PageProps {
  params: Promise<{ hotelId: string }>;
}

export default async function HotelDashboardDynamicPage({ params }: PageProps) {
  const { hotelId } = await params;

  // Only the signed-in group's own hotels (a superadmin: any hotel).
  const session = await getSession();
  if (!session) redirect("/");
  const clientId = await allowedClientId(session, decodeURIComponent(hotelId));

  const dashboardData = await loadHotelDashboard(clientId);
  const { client } = dashboardData;
  const location = [client.city, client.state].filter(Boolean).join(", ");

  return (
    <div className="w-full flex-1 flex flex-col font-sans">
      {/* ── Breadcrumb Navigation Strip ────────────────────────────────── */}
      <div className="flex items-center justify-between border-b border-[#EAE5DC] dark:border-[#8C9DA8]/15 px-6 lg:px-8 py-3.5 bg-white/70 dark:bg-[#18191D]/70 backdrop-blur-md sticky top-0 z-30">
        <div className="flex items-center gap-2 text-xs">
          <Link
            href="/group/properties"
            className="inline-flex items-center gap-1.5 text-[#B85333] dark:text-[#D4705A] hover:underline font-semibold"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Properties Portfolio</span>
          </Link>
          <span className="text-[#6E7781] dark:text-[#8C9DA8]">/</span>
          <span className="font-semibold text-[#1A1F26] dark:text-[#FAF8F5] truncate max-w-[200px] sm:max-w-none">
            {client.clientName}
          </span>
          <span className="ml-2 text-[10px] font-mono px-2 py-0.5 rounded-full bg-[#556B55]/15 text-[#556B55] dark:text-[#738678] border border-[#556B55]/30 hidden sm:inline-block">
            Hotel Drill-Down View
          </span>
        </div>

        <div className="flex items-center gap-3">
          {location && (
            <div className="hidden md:flex items-center gap-1.5 text-xs text-[#6E7781] dark:text-[#8C9DA8]">
              <MapPin className="w-3.5 h-3.5 text-[#6F848F]" />
              <span>{location}</span>
            </div>
          )}

          <Link
            href="/group/properties"
            className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg border border-[#EAE5DC] dark:border-[#8C9DA8]/20 bg-white dark:bg-[#22252B] text-[#6E7781] dark:text-[#8C9DA8] hover:text-[#1A1F26] dark:hover:text-[#FAF8F5] transition-colors shadow-xs"
          >
            <ArrowLeft className="w-3 h-3" />
            <span>Back to Portfolio</span>
          </Link>
        </div>
      </div>

      {/* ── Main Client Overview V2 Section ───────────────────────────── */}
      <div className="p-6 lg:p-8 max-w-[1760px] mx-auto w-full">
        <DateRangeProvider>
          <ClientOverviewV2 data={dashboardData} />
        </DateRangeProvider>
      </div>
    </div>
  );
}
