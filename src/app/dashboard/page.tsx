import { getSession } from "@/lib/session";
import { allowedClientId } from "@/lib/auth/client-access";
import { redirect } from "next/navigation";
import DashboardClient from "./DashboardClient";
import type { DashboardData } from "@/lib/dashboard-types";
import { loadHotelDashboard } from "@/lib/dashboard/load-hotel-dashboard";

interface DashboardPageProps {
  searchParams?: Promise<{ [key: string]: string | string[] | undefined }>;
}

export default async function DashboardServerPage({ searchParams }: DashboardPageProps) {
  const resolvedSearchParams = searchParams ? await searchParams : {};
  const rawClientId = resolvedSearchParams.clientId;
  const queryClientId =
    typeof rawClientId === "string"
      ? rawClientId
      : Array.isArray(rawClientId)
      ? rawClientId[0]
      : undefined;

  const session = await getSession();

  // Signed out → login
  if (!session) {
    redirect("/");
  }

  // The hotel this user may see (a hotel itself, a group its hotels, a superadmin any)
  const clientId = await allowedClientId(session, queryClientId);

  let dashboardData: DashboardData;
  try {
    dashboardData = await loadHotelDashboard(clientId, session.clientName);
  } catch (error) {
    console.error("Dashboard Server Component error:", error);
    redirect("/");
  }

  return <DashboardClient initialData={dashboardData} />;
}
