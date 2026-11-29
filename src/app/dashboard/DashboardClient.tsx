"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import dynamic from "next/dynamic";
// Lazy-load the AI Chat widget — its SDK bundle (~80 KB) is deferred until after
// the dashboard is interactive, shaving it from the critical path entirely.
const ChatWidget = dynamic(() => import("@/components/ChatWidget"), {
  ssr: false,
  loading: () => null,
});
import BrandWatermark from "@/components/ui/BrandWatermark";
import Sidebar from "@/components/layout/Sidebar";
import TopBar from "@/components/layout/TopBar";
import type { DashboardData } from "@/lib/dashboard-types";

import { DateRangeProvider } from "@/context/DateRangeContext";
import ClientOverviewV2 from "@/components/dashboard/v2/ClientOverviewV2";
import ClientOrdersV2 from "@/components/dashboard/orders/v2/ClientOrdersV2";
import ClientImpactV2 from "@/components/dashboard/impact/v2/ClientImpactV2";
import ClientSuppliersV2 from "@/components/dashboard/suppliers/v2/ClientSuppliersV2";
import CalculatorView from "@/components/dashboard/CalculatorView";

export default function DashboardClient({ initialData }: { initialData: DashboardData | null }) {
  const router = useRouter();
  const [data, setData] = useState<DashboardData | null>(initialData);
  const [loading, setLoading] = useState(false);
  const [activeSection, setActiveSection] = useState("overview");

  useEffect(() => {
    if (!initialData) {
      router.push("/");
    } else {
      setData(initialData);
    }

    // Read ?section= query param from client side safely
    const params = new URLSearchParams(window.location.search);
    const sec = params.get("section");
    if (sec && ["overview", "suppliers", "orders", "calculator", "impact"].includes(sec)) {
      setActiveSection(sec);
    }
  }, [initialData, router]);

  // Instant back/forward browser navigation support
  useEffect(() => {
    const handlePopState = () => {
      const params = new URLSearchParams(window.location.search);
      const sec = params.get("section");
      if (sec && ["overview", "suppliers", "orders", "calculator", "impact"].includes(sec)) {
        setActiveSection(sec);
      } else {
        setActiveSection("overview");
      }
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  const handleSectionChange = (section: string) => {
    if (section === "algorithm") {
      router.push("/algorithm");
    } else {
      setActiveSection(section);
      const params = new URLSearchParams(window.location.search);
      const clientId = params.get("clientId");
      const nextQuery = new URLSearchParams();
      nextQuery.set("section", section);
      if (clientId) nextQuery.set("clientId", clientId);
      window.history.pushState({}, "", `/dashboard?${nextQuery.toString()}`);
    }
  };

  const handleLogout = async () => {
    await fetch("/api/logout", { method: "POST" });
    localStorage.removeItem("varna_client");
    router.push("/");
  };

  // Loading state
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FAF8F5] dark:bg-[#121316] transition-colors duration-300">
        <motion.div
          className="flex flex-col items-center gap-6 w-full max-w-sm px-6"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
        >
          <div className="flex items-center gap-3">
            <img src="/logo-light.svg" alt="Varna" className="block dark:hidden h-10 w-auto" />
            <img src="/logo-dark.svg" alt="Varna" className="hidden dark:block h-10 w-auto" />
          </div>
          <div className="w-full space-y-3">
            <div className="h-4 w-full rounded-none animate-shimmer" />
            <div className="h-4 w-3/4 mx-auto rounded-none animate-shimmer" />
          </div>
          <p className="text-[10px] uppercase tracking-[0.25em] text-[#7A3F1E] dark:text-[#8C9DA8] font-semibold mt-2">
            Synthesizing Procurement Intelligence...
          </p>
        </motion.div>
      </div>
    );
  }

  if (!data) return null;

  const { client, summary, categorySpend, tierDistribution } = data;

  return (
    <DateRangeProvider>
      <div className="min-h-screen flex bg-ambient-mesh-light dark:bg-ambient-mesh-dark text-[#1A1F26] dark:text-[#FAF8F5] transition-colors duration-300 relative selection:bg-[#B85333] selection:text-white overflow-x-hidden">
        {/* Subtle brand crystal mark in page corner */}
        <BrandWatermark position="bottom-right" size={600} opacity={0.035} />

        {/* Sidebar */}
        <Sidebar
          activeSection={activeSection}
          onSectionChange={handleSectionChange}
          onLogout={handleLogout}
        />

        {/* Main content */}
        <main className="varna-main flex-1 ml-24 p-8 max-w-[1400px] overflow-x-hidden relative z-10">
          {activeSection !== "overview" && activeSection !== "orders" && activeSection !== "impact" && (
            <TopBar
              clientName={client.clientName}
              industry={client.industry}
              logoPath={client.logoPath}
              dashboardData={data}
              clientDetails={{
                "Industry Sector": client.industry,
                "Location": client.city && client.state ? `${client.city}, ${client.state}` : client.city || client.state,
                "Status": client.status || "Active",
                "Onboarding Date": client.onboardingDate,
                "Active Suppliers": summary?.totalSuppliers ? `${summary.totalSuppliers} Verified Enterprises` : undefined,
                "Total Spend": summary?.totalSpend ? `$${Math.round(summary.totalSpend / 83).toLocaleString('en-US')}` : undefined,
              }}
            />
          )}

          <AnimatePresence mode="wait">
            <motion.div
              key={activeSection}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
            >
              {activeSection === "overview" && (
                <ClientOverviewV2 data={data} />
              )}
              {activeSection === "suppliers" && (
                <ClientSuppliersV2
                  suppliersData={data.suppliers}
                  liveConfidenceData={data.liveConfidenceData || {}}
                  clientName={client.clientName}
                  industry={client.industry}
                  logoPath={client.logoPath}
                  dashboardData={data}
                />
              )}
              {activeSection === "orders" && (
                <ClientOrdersV2 dashboardData={data} />
              )}
              {activeSection === "calculator" && (
                <CalculatorView clientName={client.clientName} />
              )}
              {activeSection === "impact" && (
                <ClientImpactV2 dashboardData={data} supplierImpactData={data.supplierImpactData} />
              )}
            </motion.div>
          </AnimatePresence>
        </main>

        {/* Varna Chat Assistant */}
        <ChatWidget dashboardData={data} />
      </div>
    </DateRangeProvider>
  );
}
