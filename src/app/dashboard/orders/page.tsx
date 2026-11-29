import { getSession } from "@/lib/session";
import { allowedClientId } from "@/lib/auth/client-access";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import OrdersClient from "./OrdersClient";
import type { DashboardData } from "@/lib/dashboard-types";
import { summaryTotals, toNumberOrNull } from "@/lib/dashboard-values";

interface PageProps {
  searchParams?: Promise<{ [key: string]: string | string[] | undefined }>;
}

export default async function OrdersServerPage({ searchParams }: PageProps) {
  const resolvedSearchParams = searchParams ? await searchParams : {};
  const rawClientId = resolvedSearchParams.clientId;
  const queryClientId =
    typeof rawClientId === "string"
      ? rawClientId
      : Array.isArray(rawClientId)
      ? rawClientId[0]
      : undefined;

  const session = await getSession();

  if (!session) {
    redirect("/");
  }

  const clientId = await allowedClientId(session, queryClientId);

  const supabase = await createClient();

  try {
    const { data: clientData } = await supabase
      .from("client_master")
      .select("*")
      .eq("client_id", clientId)
      .maybeSingle();

    const { data: summaryData } = await supabase
      .from("client_summary")
      .select("*")
      .eq("client_id", clientId)
      .maybeSingle();

    const resolvedClientName = clientData?.client_name || session?.clientName || clientId;

    const dashboardData: DashboardData = {
      client: {
        clientId,
        clientName: resolvedClientName,
        industry: clientData?.industry || undefined,
        city: clientData?.city || undefined,
        state: clientData?.state || undefined,
        onboardingDate: clientData?.onboarding_date || undefined,
        status: clientData?.status || undefined,
        logoPath: clientData?.logo_path || undefined,
      },
      summary: {
        clientId,
        clientName: resolvedClientName,
        ...summaryTotals(summaryData),
        avgCScore: toNumberOrNull(summaryData?.avg_c_score_craft_only),
        womenWorkforcePercent: null,
        totalSuppliers: toNumberOrNull(summaryData?.no_active_suppliers) ?? 0,
      },
      suppliers: [],
      categorySpend: [],
      tierDistribution: [],
      supplierImpactData: [],
    };

    return <OrdersClient dashboardData={dashboardData} />;
  } catch (error) {
    console.error("Orders server page error:", error);
    return <OrdersClient dashboardData={null} />;
  }
}
