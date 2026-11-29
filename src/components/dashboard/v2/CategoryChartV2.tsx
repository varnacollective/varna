import React, { useState, useMemo } from "react";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
} from "recharts";
import { CalendarX } from "lucide-react";
import type { CategorySpend, ProductSpendItem } from "@/lib/dashboard-types";
import { useDateRange } from "@/context/DateRangeContext";

export interface OrderRegisterItem {
  order_id?: string;
  sku_id?: string;
  product_name_auto?: string;
  product_name?: string;
  category_auto?: string;
  enterprise_name_auto?: string;
  order_date: string;
  order_value_inr_auto: number;
  co2_reduction_pct: number | null;
  [key: string]: any;
}

interface CategoryChartProps {
  categorySpend?: CategorySpend[] | any[];
  data?: any[];
  products?: ProductSpendItem[];
  orderRegister?: OrderRegisterItem[];
}

const BRAND_CHART_COLORS = [
  "#9A4A2E", // Warm Terracotta
  "#3A5A40", // Botanical Sage
  "#6F8391", // Slate Mist
  "#D4C5A9", // Muted Champagne Gold
  "#1C1917", // Deep Espresso
];

/**
 * Safely parse date in DD/MM/YYYY, YYYY-MM-DD or standard string into a numeric timestamp
 */
export function parseDateToTime(dateStr: string): number {
  if (!dateStr) return 0;
  const cleanStr = String(dateStr).trim();
  const ddmmyyyyMatch = cleanStr.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (ddmmyyyyMatch) {
    const day = parseInt(ddmmyyyyMatch[1], 10);
    const month = parseInt(ddmmyyyyMatch[2], 10) - 1;
    const year = parseInt(ddmmyyyyMatch[3], 10);
    return new Date(year, month, day).getTime();
  }
  const yyyymmddMatch = cleanStr.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})/);
  if (yyyymmddMatch) {
    const year = parseInt(yyyymmddMatch[1], 10);
    const month = parseInt(yyyymmddMatch[2], 10) - 1;
    const day = parseInt(yyyymmddMatch[3], 10);
    return new Date(year, month, day).getTime();
  }
  const timestamp = Date.parse(cleanStr);
  return isNaN(timestamp) ? 0 : timestamp;
}

function formatRowAmount(amountInr: number): string {
  if (amountInr <= 0) return "$0";
  const usd = amountInr >= 500 ? Math.round(amountInr / 83) : Math.round(amountInr);
  return `$${usd.toLocaleString("en-US")}`;
}

function CustomSpendTooltip({ active, payload, label }: any) {
  if (active && payload && payload.length) {
    const value = payload[0].value;
    const usd = Math.round(value / 83);
    return (
      <div className="bg-white/95 dark:bg-[#1C1917]/95 border border-[#E8E3DA] dark:border-[#38312B] rounded-xl p-2.5 shadow-lg text-xs backdrop-blur-md">
        <p className="text-[10px] uppercase tracking-wider text-[#78716C] dark:text-[#A8A29E] font-medium mb-1">
          Order Date: {label}
        </p>
        <p className="font-serif text-sm font-medium text-[#1C1917] dark:text-[#F7F5F0] tabular-nums">
          ${usd.toLocaleString()} <span className="text-[11px] font-sans font-normal text-[#78716C] dark:text-[#A8A29E]">(₹{value.toLocaleString()})</span>
        </p>
      </div>
    );
  }
  return null;
}

function CustomCo2Tooltip({ active, payload, label }: any) {
  if (active && payload && payload.length) {
    const value = payload[0].value;
    return (
      <div className="bg-white/95 dark:bg-[#1C1917]/95 border border-[#E8E3DA] dark:border-[#38312B] rounded-xl p-2.5 shadow-lg text-xs backdrop-blur-md">
        <p className="text-[10px] uppercase tracking-wider text-[#78716C] dark:text-[#A8A29E] font-medium mb-1">
          Order Date: {label}
        </p>
        <p className="font-serif text-sm font-medium text-[#3A5A40] dark:text-[#8EAF92] tabular-nums">
          {value}% <span className="text-[11px] font-sans font-normal text-[#78716C] dark:text-[#A8A29E]">CO₂ Reduction</span>
        </p>
      </div>
    );
  }
  return null;
}

export default function CategoryChartV2({
  categorySpend,
  data,
  products,
  orderRegister,
}: CategoryChartProps) {
  const [activeToggle, setActiveToggle] = useState<"spend" | "co2">("spend");
  const [selectedProduct, setSelectedProduct] = useState<string>("");
  const { state: dateState } = useDateRange();

  const startTime = useMemo(() => {
    return dateState.startDate ? new Date(dateState.startDate + "T00:00:00").getTime() : null;
  }, [dateState.startDate]);

  const endTime = useMemo(() => {
    return dateState.endDate ? new Date(dateState.endDate + "T23:59:59").getTime() : null;
  }, [dateState.endDate]);

  // Process category-level spend metrics
  const categories = useMemo(() => {
    const rawList =
      categorySpend && categorySpend.length > 0
        ? categorySpend
        : data ?? [];

    return rawList.map((cat: any, idx: number) => {
      const name: string =
        cat.category_name || cat.categoryName || cat.name || `Category ${idx + 1}`;
      const spend: number = Number(
        cat.total_spend ?? cat.totalSpend ?? cat.total_spend_inr_auto ?? cat.spend ?? 0
      );
      const orders: number = Number(
        cat.total_orders ?? cat.totalOrders ?? cat.total_units_auto ?? 0
      );
      const E: number = Number(cat.E ?? cat.eScore ?? cat.e_score ?? cat.e_pillar_score ?? 0);
      const S: number = Number(cat.S ?? cat.sScore ?? cat.s_score ?? cat.s_pillar_score ?? 0);
      const G: number = Number(cat.G ?? cat.gScore ?? cat.g_score ?? cat.g_pillar_score ?? 0);

      return {
        category_name: name,
        categoryName: name,
        total_spend: spend,
        totalSpend: spend,
        totalOrders: orders,
        E,
        S,
        G,
        color: BRAND_CHART_COLORS[idx % BRAND_CHART_COLORS.length],
      };
    });
  }, [categorySpend, data]);

  const totalSpend = useMemo(() => {
    return categories.reduce((sum, c) => sum + c.total_spend, 0);
  }, [categories]);

  // Real order_register rows only
  const allOrderRegisterData = useMemo<OrderRegisterItem[]>(() => orderRegister ?? [], [orderRegister]);

  // Populate unique products dynamically from current data context
  const productOptions = useMemo(() => {
    const map = new Map<string, { value: string; label: string }>();

    allOrderRegisterData.forEach((row) => {
      const name = row.product_name_auto || row.product_name || row.sku_id;
      if (name && !map.has(name)) {
        const label = row.sku_id ? `${name} (${row.sku_id})` : name;
        map.set(name, { value: name, label });
      }
    });

    if (products && products.length > 0) {
      products.forEach((p) => {
        const name = p.productName || p.skuId;
        if (name && !map.has(name)) {
          const label = p.skuId ? `${name} (${p.skuId})` : name;
          map.set(name, { value: name, label });
        }
      });
    }

    return Array.from(map.values());
  }, [allOrderRegisterData, products]);

  // Derived currently selected product
  const currentSelectedProduct = useMemo(() => {
    if (selectedProduct && productOptions.some((p) => p.value === selectedProduct)) {
      return selectedProduct;
    }
    return productOptions[0]?.value || "";
  }, [selectedProduct, productOptions]);

  // Filter time-series data by product AND active date filter range
  const filteredTimeSeriesData = useMemo(() => {
    if (!currentSelectedProduct) return [];

    const matches = allOrderRegisterData.filter((row) => {
      const name = row.product_name_auto || row.product_name || "";
      const sku = row.sku_id || "";
      const isProductMatch = name === currentSelectedProduct || sku === currentSelectedProduct;
      if (!isProductMatch) return false;

      // Filter by active date range
      if (startTime || endTime) {
        const rowTime = parseDateToTime(row.order_date);
        if (rowTime > 0) {
          if (startTime && rowTime < startTime) return false;
          if (endTime && rowTime > endTime) return false;
        }
      }
      return true;
    });

    // Chronological sort using parsed timestamp
    const sorted = [...matches].sort((a, b) => {
      return parseDateToTime(a.order_date) - parseDateToTime(b.order_date);
    });

    return sorted.map((row) => {
      const spend = Number(
        row.order_value_inr_auto ?? row.order_value ?? row.orderValue ?? row.spend ?? 0
      );
      const co2 =
        row.co2_reduction_pct !== null && row.co2_reduction_pct !== undefined
          ? Number(row.co2_reduction_pct)
          : 0;

      return {
        order_date: row.order_date || "N/A",
        order_value_inr_auto: spend,
        co2_reduction_pct: co2,
        product_name: row.product_name_auto || row.product_name || selectedProduct,
        sku_id: row.sku_id || "",
      };
    });
  }, [allOrderRegisterData, currentSelectedProduct, startTime, endTime, selectedProduct]);

  return (
    <div className="flex flex-col h-full">
      {/* 1. Toggle Controls: Refined recessed pill container */}
      <div className="flex items-center gap-1 mb-4 p-1 rounded-xl bg-[#F3F0EA] dark:bg-[#272C34] border border-[#E6E1D6] dark:border-white/10 w-fit">
        <button
          type="button"
          onClick={() => setActiveToggle("spend")}
          className={`px-3.5 py-1.5 rounded-lg text-xs transition-all duration-200 cursor-pointer ${
            activeToggle === "spend"
              ? "bg-white dark:bg-[#1C1917] text-[#1C1917] dark:text-[#FAF8F5] shadow-xs font-semibold"
              : "text-[#78716C] dark:text-[#A8A29E] hover:text-[#1C1917] dark:hover:text-[#FAF8F5] font-medium"
          }`}
        >
          Spend by Category
        </button>
        <button
          type="button"
          onClick={() => setActiveToggle("co2")}
          className={`px-3.5 py-1.5 rounded-lg text-xs transition-all duration-200 cursor-pointer ${
            activeToggle === "co2"
              ? "bg-white dark:bg-[#1C1917] text-[#1C1917] dark:text-[#FAF8F5] shadow-xs font-semibold"
              : "text-[#78716C] dark:text-[#A8A29E] hover:text-[#1C1917] dark:hover:text-[#FAF8F5] font-medium"
          }`}
        >
          Product Trends & CO₂ Reduction
        </button>
      </div>

      {/* Spend View: Segmented horizontal bar, category rows with smooth transitions, and mini donut chart */}
      {activeToggle === "spend" && (
        <div className="space-y-4 flex-1 flex flex-col justify-between">
          {/* Segmented Horizontal Bar with smooth CSS transitions */}
          <div className="w-full h-3 rounded-full overflow-hidden flex bg-[#EFECE6] dark:bg-white/10 gap-1 my-2">
            {categories.map((cat) => {
              const pct = totalSpend > 0 ? (cat.total_spend / totalSpend) * 100 : 0;
              if (pct <= 0) return null;
              return (
                <div
                  key={cat.category_name}
                  style={{
                    width: `${pct}%`,
                    backgroundColor: cat.color,
                  }}
                  className="h-full transition-all duration-500 ease-out first:rounded-l-full last:rounded-r-full hover:opacity-90"
                  title={`${cat.category_name}: ${pct.toFixed(1)}% (${formatRowAmount(cat.total_spend)})`}
                />
              );
            })}
          </div>

          {/* 2-Column Layout: Left Category Rows, Right Mini Donut Chart */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center mt-2 flex-1">
            {/* Left: Category Rows aligned with subtle horizontal hairlines */}
            <div className="md:col-span-7 divide-y divide-[#F0EDE6] dark:divide-white/[0.06]">
              {categories.map((cat) => {
                const pctVal = totalSpend > 0 ? (cat.total_spend / totalSpend) * 100 : 0;
                const pctStr = pctVal % 1 === 0 ? pctVal.toString() : pctVal.toFixed(1);
                const isZero = cat.total_spend === 0;

                return (
                  <div
                    key={cat.category_name}
                    className={`flex items-center justify-between text-[14px] sm:text-[15px] py-2.5 transition-opacity duration-300 ${
                      isZero ? "opacity-40" : "opacity-100"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-[130px]">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0 shadow-xs"
                        style={{ backgroundColor: cat.color }}
                      />
                      <span className="text-[#1C1917] dark:text-[#F3EFE7] font-medium text-sm truncate">
                        {cat.category_name}
                      </span>
                    </div>

                    {/* Custom horizontal bar with smooth transitions */}
                    <div className="hidden sm:block flex-1 max-w-[110px] mx-2.5">
                      <div className="h-1.5 w-full bg-[#EFECE6] dark:bg-white/10 rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-500 ease-out"
                          style={{
                            width: `${pctVal}%`,
                            backgroundColor: cat.color,
                          }}
                        />
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      <span className="text-[#78716C] dark:text-[#9A948A] font-normal text-xs sm:text-sm tabular-nums">
                        {formatRowAmount(cat.total_spend)}
                      </span>
                      <span className="font-semibold text-[#1C1917] dark:text-[#F3EFE7] min-w-[42px] text-right tabular-nums text-xs sm:text-sm">
                        {pctStr}%
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Right: Mini Donut Chart in softly bordered card with smooth transitions */}
            <div className="md:col-span-5 flex flex-col items-center justify-center p-4 rounded-xl bg-[#FAF8F5] dark:bg-[#272C34] border border-[#ECE8DF] dark:border-white/[0.08] relative h-full min-h-[170px] shadow-xs">
              <div className="w-full h-32 relative flex items-center justify-center">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={
                        totalSpend > 0
                          ? categories.filter((c) => c.total_spend > 0)
                          : [{ category_name: "Empty", total_spend: 1, color: "#E5E1D8" }]
                      }
                      dataKey="total_spend"
                      nameKey="category_name"
                      cx="50%"
                      cy="50%"
                      innerRadius={36}
                      outerRadius={52}
                      paddingAngle={totalSpend > 0 ? 3 : 0}
                      strokeWidth={1}
                      stroke="rgba(0,0,0,0.06)"
                      isAnimationActive={true}
                      animationDuration={600}
                    >
                      {(totalSpend > 0
                        ? categories.filter((c) => c.total_spend > 0)
                        : [{ color: "#E5E1D8" }]
                      ).map((entry, index) => (
                        <Cell key={`donut-cell-${index}`} fill={entry.color} />
                      ))}
                    </Pie>
                  </PieChart>
                </ResponsiveContainer>
                {/* Center text inside mini donut */}
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                  <span className="text-xs font-semibold text-[#1C1917] dark:text-[#F3EFE7] tracking-tight tabular-nums transition-all duration-300">
                    {formatRowAmount(totalSpend)}
                  </span>
                  <span className="text-[9px] uppercase tracking-wider text-[#78716C] dark:text-[#A8A29E] font-medium">
                    Total
                  </span>
                </div>
              </div>
              <div className="flex items-center justify-center gap-1.5 mt-1 text-[10px] text-[#78716C] dark:text-[#A8A29E]">
                <span className="w-1.5 h-1.5 rounded-full bg-[#3A5A40] dark:bg-[#9DB4A0]" />
                <span className="font-medium">Spend Distribution</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 2. Product Trends & CO2 Emissions Time-Series View */}
      {activeToggle === "co2" && (
        <div className="space-y-3.5">
          {/* Action 2: Native <select> dropdown populated with unique products */}
          <div className="flex flex-col gap-1.5 p-2.5 rounded-xl bg-black/[0.03] dark:bg-white/[0.04] border border-black/[0.06] dark:border-white/[0.08]">
            <label
              htmlFor="product-select"
              className="text-[11px] font-medium text-[#78716C] dark:text-[#A8A29E] flex items-center justify-between"
            >
              <span>Filter by Product / SKU:</span>
              <span className="text-[10px] text-[#9A4A2E] dark:text-[#E07A57] font-semibold tabular-nums">
                {filteredTimeSeriesData.length} recorded {filteredTimeSeriesData.length === 1 ? "order" : "orders"}
              </span>
            </label>
            <select
              id="product-select"
              value={currentSelectedProduct}
              onChange={(e) => setSelectedProduct(e.target.value)}
              className="w-full text-xs font-normal bg-white dark:bg-[#1D2127] border border-[#E8E3DA] dark:border-white/15 rounded-lg px-2.5 py-1.5 text-[#1C1917] dark:text-[#F3EFE7] focus:outline-none focus:ring-1 focus:ring-[#9A4A2E] dark:focus:ring-[#E07A57] cursor-pointer shadow-xs truncate"
            >
              {productOptions.map((opt) => (
                <option
                  key={opt.value}
                  value={opt.value}
                  className="bg-white dark:bg-[#1D2127] text-[#1C1917] dark:text-[#F3EFE7]"
                >
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {/* Time-Series Area Charts with subtle gradient fills and custom tooltips */}
          {filteredTimeSeriesData.length === 0 ? (
            <div className="py-12 px-4 text-center rounded-xl bg-[#FAF8F5] dark:bg-[#24201C] border border-[#E8E3DA] dark:border-white/[0.06] flex flex-col items-center justify-center my-2">
              <div className="w-10 h-10 rounded-full bg-white dark:bg-[#1C1917] border border-[#E8E3DA] dark:border-[#38312B] flex items-center justify-center text-[#78716C] dark:text-[#A8A29E] mb-2.5 shadow-xs">
                <CalendarX className="w-4 h-4" />
              </div>
              <p className="text-xs font-medium text-[#1C1917] dark:text-[#F3EFE7]">
                No recorded orders in this period
              </p>
              <p className="text-[11px] text-[#78716C] dark:text-[#A8A29E] mt-1 max-w-xs leading-relaxed">
                No transactions were recorded for this product between the active filter dates. Try selecting &quot;All time&quot; or expanding your date range.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {/* Chart 1 (Spend vs Time): AreaChart with gradient fill and custom tooltip */}
              <div className="bg-[#FAF8F5] dark:bg-[#201C18] border border-[#ECE8DF] dark:border-white/[0.06] rounded-xl p-3 shadow-xs">
                <div className="flex items-center justify-between mb-1 px-1">
                  <span className="text-[11px] font-medium text-[#1C1917] dark:text-[#F3EFE7]">
                    Spend vs Time
                  </span>
                  <span className="text-[10px] text-[#9A4A2E] dark:text-[#E07A57] font-semibold">
                    Order Spend
                  </span>
                </div>
                <div className="h-36 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart
                      data={filteredTimeSeriesData}
                      margin={{ top: 15, right: 15, bottom: 20, left: 15 }}
                    >
                      <defs>
                        <linearGradient id="spendAreaGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#9A4A2E" stopOpacity={0.15} />
                          <stop offset="100%" stopColor="#9A4A2E" stopOpacity={0.0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E6E1D6" vertical={false} />
                      <XAxis
                        dataKey="order_date"
                        tick={{ fontSize: 10, fill: "#78716C" }}
                        tickLine={false}
                        axisLine={{ stroke: "#E6E1D6" }}
                      />
                      <YAxis
                        tick={{ fontSize: 10, fill: "#78716C" }}
                        tickLine={false}
                        axisLine={false}
                        tickFormatter={(v) => (v >= 1000 ? `$${Math.round(v / 83).toLocaleString()}` : `$${v}`)}
                        width={46}
                      />
                      <Tooltip content={<CustomSpendTooltip />} />
                      <Area
                        type="monotone"
                        dataKey="order_value_inr_auto"
                        name="Order Spend"
                        stroke="#9A4A2E"
                        strokeWidth={2}
                        fill="url(#spendAreaGrad)"
                        dot={{ r: 3.5, fill: "#9A4A2E" }}
                        activeDot={{ r: 5.5, fill: "#9A4A2E" }}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Chart 2 (CO2 Reduction vs Time): AreaChart with gradient fill and custom tooltip */}
              <div className="bg-[#FAF8F5] dark:bg-[#201C18] border border-[#ECE8DF] dark:border-white/[0.06] rounded-xl p-3 shadow-xs">
                <div className="flex items-center justify-between mb-1 px-1">
                  <span className="text-[11px] font-medium text-[#1C1917] dark:text-[#F3EFE7]">
                    CO₂ Reduction vs Time
                  </span>
                  <span className="text-[10px] text-[#3A5A40] dark:text-[#8EAF92] font-semibold">
                    Reduction %
                  </span>
                </div>
                <div className="h-36 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart
                      data={filteredTimeSeriesData}
                      margin={{ top: 15, right: 15, bottom: 20, left: 15 }}
                    >
                      <defs>
                        <linearGradient id="co2AreaGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#3A5A40" stopOpacity={0.15} />
                          <stop offset="100%" stopColor="#3A5A40" stopOpacity={0.0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E6E1D6" vertical={false} />
                      <XAxis
                        dataKey="order_date"
                        tick={{ fontSize: 10, fill: "#78716C" }}
                        tickLine={false}
                        axisLine={{ stroke: "#E6E1D6" }}
                      />
                      <YAxis
                        domain={[0, 100]}
                        ticks={[0, 25, 50, 75, 100]}
                        tick={{ fontSize: 10, fill: "#78716C" }}
                        tickLine={false}
                        axisLine={false}
                        tickFormatter={(v) => `${v}%`}
                        width={38}
                      />
                      <Tooltip content={<CustomCo2Tooltip />} />
                      <Area
                        type="monotone"
                        dataKey="co2_reduction_pct"
                        name="CO2 Reduction (%)"
                        stroke="#3A5A40"
                        strokeWidth={2}
                        fill="url(#co2AreaGrad)"
                        dot={{ r: 3.5, fill: "#3A5A40" }}
                        activeDot={{ r: 5.5, fill: "#3A5A40" }}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export { CategoryChartV2 };
