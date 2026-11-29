"use client";

import { useState, useEffect, useMemo } from "react";
import type { DashboardData, ClientOrderItem } from "@/lib/dashboard-types";
import { getClientLogoFallback } from "@/lib/dashboard-types";
import { useDateRange } from "@/context/DateRangeContext";
import TopBarV2 from "@/components/dashboard/v2/TopBarV2";
import OrdersHeroV2 from "./OrdersHeroV2";
import OrdersKpiV2 from "./OrdersKpiV2";
import AllOrdersTableV2 from "./AllOrdersTableV2";
import OrderDetailPanel from "./OrderDetailPanel";
import FooterDisclaimerV2 from "./FooterDisclaimerV2";
import { X } from "lucide-react";

const NO_ORDERS: ClientOrderItem[] = [];

interface ClientOrdersV2Props {
  dashboardData?: DashboardData | null;
  evidencePanel?: React.ReactNode;
}

export default function ClientOrdersV2({
  dashboardData,
  evidencePanel,
}: ClientOrdersV2Props) {
  const { state: dateState } = useDateRange();
  const isPeriodFiltered = Boolean(dateState.startDate || dateState.endDate);

  // Order rows with evidence status and checklist aren't in the database yet, so the list is empty
  // until that source is connected. Never fill it with sample orders.
  const orders = NO_ORDERS;

  const filteredOrders = useMemo(() => {
    if (!isPeriodFiltered) return orders;
    const start = dateState.startDate ? new Date(dateState.startDate + "T00:00:00") : null;
    const end = dateState.endDate ? new Date(dateState.endDate + "T23:59:59") : null;

    return orders.filter((order) => {
      if (!order.orderDate) return true;
      const orderDate = new Date(order.orderDate);
      if (isNaN(orderDate.getTime())) return true;
      if (start && orderDate < start) return false;
      if (end && orderDate > end) return false;
      return true;
    });
  }, [orders, isPeriodFiltered, dateState.startDate, dateState.endDate]);

  const [selectedOrderNumber, setSelectedOrderNumber] = useState<string>("");
  const [activeFilter, setActiveFilter] = useState<"all" | "awaiting">("all");
  const [isMobileSheetOpen, setIsMobileSheetOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(false);

  // Client info (database values only)
  const clientName = dashboardData?.client?.clientName || "";
  const industry = dashboardData?.client?.industry || "";
  const logoPath = dashboardData?.client?.logoPath || getClientLogoFallback(clientName);

  // Totals: from the order rows when there are any, otherwise from the hotel summary
  // (which can't be split by date, so a date filter shows "No data yet").
  const summary = dashboardData?.summary;
  const hasOrderRows = filteredOrders.length > 0;
  const totalOrders = hasOrderRows ? filteredOrders.length : isPeriodFiltered ? null : summary?.totalOrders ?? null;
  const totalSpend = hasOrderRows
    ? filteredOrders.reduce((acc, o) => acc + o.orderValue, 0)
    : isPeriodFiltered ? null : summary?.totalSpend ?? null;
  const vettedSuppliersCount = hasOrderRows
    ? new Set(filteredOrders.map((o) => o.supplierName)).size
    : isPeriodFiltered ? null : summary?.totalSuppliers || null;

  // Keep selected order in sync when filtered orders change
  useEffect(() => {
    if (filteredOrders.length > 0) {
      if (!filteredOrders.some(o => o.orderNumber === selectedOrderNumber)) {
        setSelectedOrderNumber(filteredOrders[0].orderNumber);
      }
    }
  }, [filteredOrders, selectedOrderNumber]);

  useEffect(() => {
    const checkMobile = () => {
      setIsMobile(window.innerWidth < 768);
    };
    checkMobile();
    window.addEventListener("resize", checkMobile);
    return () => window.removeEventListener("resize", checkMobile);
  }, []);

  const selectedOrder =
    filteredOrders.find((o) => o.orderNumber === selectedOrderNumber) || filteredOrders[0] || null;

  // Active detail panel: custom passed prop or built-in OrderDetailPanel
  const activeDetailPanel = evidencePanel || (selectedOrder ? <OrderDetailPanel order={selectedOrder} /> : null);
  const hasDetailPanel = Boolean(activeDetailPanel);

  const handleSelectOrder = (order: ClientOrderItem) => {
    setSelectedOrderNumber(order.orderNumber);
    if (isMobile) {
      setIsMobileSheetOpen(true);
    }
  };

  const handleSelectAwaitingFilter = () => {
    setActiveFilter("awaiting");
    const awaitingOrder = filteredOrders.find((o) => o.evidenceStatus === "Awaiting certificate");
    if (awaitingOrder) {
      setSelectedOrderNumber(awaitingOrder.orderNumber);
    }
  };

  return (
    <div className="client-orders-v2 w-full max-w-[1760px] mx-auto space-y-6 pb-32">
      {/* 1. Top Bar */}
      <TopBarV2
        clientName={clientName}
        industry={industry}
        logoPath={logoPath}
        dashboardData={dashboardData}
      />

      {/* 2. Hero Section */}
      <OrdersHeroV2
        dashboardData={dashboardData}
      />

      {/* 3. KPI Row */}
      <OrdersKpiV2
        totalOrders={totalOrders}
        totalSpend={totalSpend}
        vettedSuppliersCount={vettedSuppliersCount}
      />

      {/* 4. Desktop & Tablet Split View: All Orders Table (8 cols) + Evidence Detail Panel (4 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className={hasDetailPanel ? "lg:col-span-8" : "lg:col-span-12"}>
          <AllOrdersTableV2
            orders={filteredOrders}
            selectedOrderNumber={selectedOrderNumber}
            onSelectOrder={handleSelectOrder}
            activeFilter={activeFilter}
            onFilterChange={setActiveFilter}
            totalSpend={totalSpend}
          />
        </div>

        {hasDetailPanel && (
          <div className="hidden lg:block lg:col-span-4">
            {activeDetailPanel}
          </div>
        )}
      </div>

      {/* 5. Mobile Bottom Sheet Modal (≤767px) */}
      {hasDetailPanel && isMobileSheetOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[9999] flex items-end justify-center bg-black/60 backdrop-blur-xs p-0 sm:hidden"
          onClick={() => setIsMobileSheetOpen(false)}
        >
          <div
            className="
              bg-white dark:bg-[#20242B] w-full rounded-t-[28px] max-h-[85vh] overflow-y-auto p-6 relative shadow-2xl
              border-t border-black/10 dark:border-white/15 animate-in slide-in-from-bottom duration-300
            "
            onClick={(e) => e.stopPropagation()}
          >
            {/* Sheet Handle */}
            <div className="w-12 h-1.5 rounded-full bg-black/15 dark:bg-white/20 mx-auto mb-4" />

            {/* Close Button */}
            <button
              type="button"
              onClick={() => setIsMobileSheetOpen(false)}
              className="absolute top-5 right-5 p-2 rounded-full bg-black/5 dark:bg-white/10 text-[#5B564E] dark:text-[#C2BCB0] hover:text-black dark:hover:text-white"
              aria-label="Close evidence panel"
            >
              <X className="w-5 h-5" />
            </button>

            {activeDetailPanel}
          </div>
        </div>
      )}

      {/* 6. Disclaimer Bar */}
      <FooterDisclaimerV2 />
    </div>
  );
}
