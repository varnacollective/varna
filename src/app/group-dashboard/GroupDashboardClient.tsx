"use client";

import React, { useState } from "react";
import {
  Award,
  Building2,
  Users,
  Coins,
  Leaf,
  ShieldCheck,
  Car,
  Trees,
  Search,
  Sun,
  Moon,
  Sparkles,
  Quote,
} from "lucide-react";
import { useTheme } from "next-themes";
import {
  PieChart,
  Pie,
  Cell,
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip as RechartsTooltip,
} from "recharts";

import LeaderboardTable from "@/components/Group/LeaderboardTable";
import RadialGauge from "@/components/ui/RadialGauge";
import PillarBreakdownHoverCard from "@/components/ui/PillarBreakdownHoverCard";
import GroupOverallScorePopover from "@/components/ui/GroupOverallScorePopover";
import DateRangeFilter from "@/components/ui/DateRangeFilter";
import { DateRangeProvider } from "@/context/DateRangeContext";
import {
  type FullGroupDashboardData,
  type HotelLeaderboardItem,
  type SupplierBandSpend,
  type SupplierTierCount,
} from "@/types/group-dashboard";
import { NO_DATA, formatCount, formatLakhs, groupBand } from "@/lib/dashboard-values";

interface GroupDashboardClientProps {
  initialData: FullGroupDashboardData;
}

/** "62.0 / Emerging", or "No data yet". */
function pillarLabel(score: number | null): string {
  return score === null ? NO_DATA : `${score.toFixed(1)} / ${groupBand(score)}`;
}

export default function GroupDashboardClient({ initialData }: GroupDashboardClientProps) {
  const { summary, hotels, spendByBand, tierDistribution } = initialData;
  const { theme, setTheme } = useTheme();

  const [searchTerm, setSearchTerm] = useState("");

  const filteredHotels = hotels.filter((h: HotelLeaderboardItem) => {
    const term = searchTerm.toLowerCase();
    return (
      h.clientName.toLowerCase().includes(term) ||
      h.city.toLowerCase().includes(term) ||
      h.country.toLowerCase().includes(term) ||
      h.propertyType.toLowerCase().includes(term)
    );
  });

  const formatNum = formatCount;
  const pillars = [
    { key: "E" as const, label: "Environmental", range: "E1–E6", score: summary.avgE, color: "#556B55", text: "text-[#556B55] dark:text-[#7B9B7B]", chip: "bg-[#556B55]/10 text-[#556B55] dark:text-[#7B9B7B]" },
    { key: "S" as const, label: "Social", range: "S1–S4", score: summary.avgS, color: "#B85333", text: "text-[#B85333] dark:text-[#D4705A]", chip: "bg-[#B85333]/10 text-[#B85333] dark:text-[#D4705A]" },
    { key: "G" as const, label: "Governance", range: "G1–G3", score: summary.avgG, color: "#2A3644", text: "text-[#2A3644] dark:text-[#96AAB4]", chip: "bg-[#6F848F]/15 text-[#6F848F] dark:text-[#96AAB4]" },
    { key: "C" as const, label: "Cultural", range: "C1–C3", score: summary.avgC, color: "#A89C82", text: "text-[#A89C82] dark:text-[#C5A059]", chip: "bg-[#A89C82]/15 text-[#A89C82] dark:text-[#C5A059]" },
  ];

  return (
    <DateRangeProvider>
      <div className="w-full font-sans">
        {/* ── Top Header Bar / Hero Band ──────────────────────────────────────────────────── */}
        <header className="varna-grp-header px-6 md:px-8 py-8 bg-gradient-to-r from-[#FAF8F5] via-[#F4EFEA] to-[#FAF8F5] dark:from-[#18191D] dark:via-[#22252B] dark:to-[#18191D] border-b border-[#EAE5DC] dark:border-[#8C9DA8]/15 shadow-xs">
          <div className="max-w-[1600px] mx-auto flex flex-col md:flex-row md:items-start justify-between gap-6">
            <div className="space-y-2">
              <div className="text-[10px] uppercase font-sans font-semibold tracking-[0.22em] text-[#B85333] dark:text-[#D4705A] flex items-center gap-2">

                <span>GROUP SUSTAINABILITY DASHBOARD</span>
              </div>
              <h1 className="varna-grp-hero-h1 font-serif text-3xl sm:text-4xl lg:text-5xl text-[#1A1F26] dark:text-[#FAF8F5] tracking-tight font-normal leading-tight">
                A more responsible hospitality, together.
              </h1>
              <p className="text-xs font-sans text-[#6E7781] dark:text-[#8C9DA8] flex flex-wrap items-center gap-2 pt-1 font-light">
                <span className="font-medium text-[#1A1F26] dark:text-[#FAF8F5]">{summary.parentGroup}</span>
                <span>&bull;</span>
                <span>{summary.noProperties} Portfolio Properties</span>
              </p>
            </div>

            <div className="flex flex-col items-start md:items-end gap-3">
              <div className="flex items-center gap-3">
                <button
                  onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
                  className="p-2 rounded-lg bg-white dark:bg-[#1E2028] border border-[#EAE5DC] dark:border-[#8C9DA8]/20 text-[#6E7781] dark:text-[#8C9DA8] hover:text-[#1A1F26] dark:hover:text-[#FAF8F5] transition-all shadow-xs cursor-pointer"
                  title="Toggle Light/Dark Theme"
                >
                  {theme === "dark" ? <Sun className="w-4 h-4 text-[#C5A059]" /> : <Moon className="w-4 h-4 text-[#1A1F26]" />}
                </button>

                <DateRangeFilter />
              </div>

              <div className="text-right hidden sm:block">
                <span className="text-[9px] uppercase tracking-[0.2em] font-semibold text-[#6E7781] dark:text-[#8C9DA8] block">
                  PEOPLE &bull; PLACES &bull; A BRIGHTER TOMORROW
                </span>
                <span className="text-[11px] font-serif italic text-[#6E7781] dark:text-[#8C9DA8]">
                  Responsible choices deliver lasting value.
                </span>
              </div>
            </div>
          </div>
        </header>

        <div className="varna-grp-content p-6 lg:p-8 space-y-8 max-w-[1600px] mx-auto w-full">
          {/* ── Executive KPI Strip (Differentiated Hero Metric) ────────────────────────────────────────── */}
          <section className="varna-grp-kpi-strip grid grid-cols-2 sm:grid-cols-3 lg:flex lg:items-stretch gap-3">
            {/* HERO METRIC CARD: Group Avg Score — hover for pillar breakdown */}
            <GroupOverallScorePopover
              score={summary.avgVarnaScore ?? 0}
              eScore={summary.avgE ?? 0}
              sScore={summary.avgS ?? 0}
              gScore={summary.avgG ?? 0}
              cScore={summary.avgC ?? 0}
              disabled={summary.avgVarnaScore === null}
              className="col-span-2 sm:col-span-2 lg:flex-[1.3] lg:min-w-[210px]"
            >
              <div className="bg-gradient-to-br from-[#B85333]/10 via-white to-white dark:from-[#B85333]/20 dark:via-[#1E2028] dark:to-[#1E2028] border border-[#B85333]/40 rounded-xl px-4 py-3.5 shadow-md flex flex-col justify-between relative overflow-hidden cursor-pointer group w-full h-full">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-[10px] uppercase font-sans font-bold tracking-wider text-[#B85333] dark:text-[#D4705A]">
                    <Award className="w-4 h-4 text-[#B85333] shrink-0" />
                    <span className="whitespace-nowrap">Group Sutra Verified Score</span>
                  </div>

                </div>
                <div className="mt-2 flex items-baseline gap-2">
                  {summary.avgVarnaScore !== null ? (
                    <>
                      <span className="text-3xl sm:text-4xl lg:text-4xl font-sans font-medium text-[#1A1F26] dark:text-[#FAF8F5] tracking-tight leading-none">
                        {summary.avgVarnaScore.toFixed(1)}
                      </span>
                      <span className="text-xs font-light text-[#6E7781] dark:text-[#8C9DA8]">/ 100 benchmark</span>
                    </>
                  ) : (
                    <span className="text-sm text-[#6E7781] dark:text-[#8C9DA8]">{NO_DATA}</span>
                  )}
                </div>

              </div>
            </GroupOverallScorePopover>

            <div className="bg-white dark:bg-[#1E2028] border border-[#EAE5DC] dark:border-[#8C9DA8]/20 rounded-xl px-4 py-3.5 shadow-card-light dark:shadow-elevation-dark-low flex flex-col gap-1.5 lg:flex-1 lg:min-w-[130px]">
              <div className="flex items-center gap-1.5 text-[10px] uppercase font-sans font-semibold text-[#6E7781] dark:text-[#8C9DA8]">
                <Building2 className="w-3.5 h-3.5 text-[#556B55] shrink-0" />
                <span className="whitespace-nowrap">Properties</span>
              </div>
              <div>
                <span className="text-2xl lg:text-3xl font-sans font-medium text-[#1A1F26] dark:text-[#FAF8F5] leading-tight">
                  {summary.noProperties}
                </span>
              </div>
            </div>

            <div className="bg-white dark:bg-[#1E2028] border border-[#EAE5DC] dark:border-[#8C9DA8]/20 rounded-xl px-4 py-3.5 shadow-card-light dark:shadow-elevation-dark-low flex flex-col gap-1.5 lg:flex-[1.2] lg:min-w-[165px]">
              <div className="flex items-center gap-1.5 text-[10px] uppercase font-sans font-semibold text-[#6E7781] dark:text-[#8C9DA8]">
                <Users className="w-3.5 h-3.5 text-[#B85333] shrink-0" />
                <span className="whitespace-nowrap">Active Suppliers</span>
              </div>
              <div>
                <span className="text-2xl lg:text-3xl font-sans font-medium text-[#1A1F26] dark:text-[#FAF8F5] leading-tight">
                  {summary.noActiveSupplierRelationships}
                </span>
                <span className="text-[10px] text-[#6E7781] block font-mono">Verified Ledger</span>
              </div>
            </div>

            <div className="bg-white dark:bg-[#1E2028] border border-[#EAE5DC] dark:border-[#8C9DA8]/20 rounded-xl px-4 py-3.5 shadow-card-light dark:shadow-elevation-dark-low flex flex-col gap-1.5 lg:flex-[1.25] lg:min-w-[175px]">
              <div className="flex items-center gap-1.5 text-[10px] uppercase font-sans font-semibold text-[#6E7781] dark:text-[#8C9DA8]">
                <Coins className="w-3.5 h-3.5 text-[#6F848F] shrink-0" />
                <span className="whitespace-nowrap">Sustainable Spend</span>
              </div>
              <div>
                <span className="text-xl lg:text-2xl font-sans font-medium text-[#1A1F26] dark:text-[#FAF8F5] leading-tight">
                  {formatLakhs(summary.totalSpend)}
                </span>
                {summary.totalSpend !== null && (
                  <span className="text-[10px] text-[#6E7781] block font-mono">
                    ${Math.round(summary.totalSpend / 83 / 1000).toLocaleString("en-US")}K Eq.
                  </span>
                )}
              </div>
            </div>

            <div className="bg-white dark:bg-[#1E2028] border border-[#EAE5DC] dark:border-[#8C9DA8]/20 rounded-xl px-4 py-3.5 shadow-card-light dark:shadow-elevation-dark-low flex flex-col gap-1.5 lg:flex-1 lg:min-w-[130px]">
              <div className="flex items-center gap-1.5 text-[10px] uppercase font-sans font-semibold text-[#6E7781] dark:text-[#8C9DA8]">
                <Leaf className="w-3.5 h-3.5 text-[#556B55] shrink-0" />
                <span className="whitespace-nowrap">Total CO₂e</span>
              </div>
              <div>
                <span className="text-lg lg:text-xl font-sans font-medium text-[#1A1F26] dark:text-[#FAF8F5] leading-tight">
                  {formatNum(summary.totalCo2eKg)}
                  {summary.totalCo2eKg !== null && <span className="text-[10px] font-normal text-[#6E7781]"> kg</span>}
                </span>
                <span className="text-[10px] text-[#6E7781] block font-mono">Gross Footprint</span>
              </div>
            </div>

            {/* EQUIVALENTS CARD WITH ICONS */}
            <div className="col-span-2 sm:col-span-1 bg-white dark:bg-[#1E2028] border border-[#EAE5DC] dark:border-[#8C9DA8]/20 rounded-xl px-4 py-3.5 shadow-card-light dark:shadow-elevation-dark-low flex flex-col gap-2 lg:flex-[1.15] lg:min-w-[165px]">
              <div className="flex items-center justify-between text-[10px] uppercase font-sans font-semibold text-[#6E7781] dark:text-[#8C9DA8]">
                <span className="whitespace-nowrap">Equivalents</span>
                <div className="flex items-center gap-1 shrink-0">
                  <Car className="w-3.5 h-3.5 text-[#6F848F]" />
                  <Trees className="w-3.5 h-3.5 text-[#556B55]" />
                </div>
              </div>
              <div className="space-y-1.5 text-xs font-mono">
                <div className="flex items-center justify-start gap-2 text-[11px]">
                  <div className="flex items-center gap-1.5 text-[#6E7781] dark:text-[#8C9DA8] shrink-0">
                    <Car className="w-3 h-3 text-[#6F848F] shrink-0" />
                    <span className="whitespace-nowrap">Car Kms:</span>
                  </div>
                  <span className="font-bold text-[#1A1F26] dark:text-[#FAF8F5] whitespace-nowrap">{formatNum(summary.carKmAvoided)}</span>
                </div>
                <div className="flex items-center justify-start gap-2 text-[11px]">
                  <div className="flex items-center gap-1.5 text-[#6E7781] dark:text-[#8C9DA8] shrink-0">
                    <Trees className="w-3 h-3 text-[#556B55] shrink-0" />
                    <span className="whitespace-nowrap">Trees Planted:</span>
                  </div>
                  <span className="font-bold text-[#556B55] dark:text-[#7B9B7B] whitespace-nowrap">{formatNum(summary.treesEquivalent)}</span>
                </div>
              </div>
            </div>
          </section>

          {/* ── ESG Pillar Dials with Hover Breakdowns & Tier Legend ───────────────── */}
          <section className="varna-grp-esg-grid grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-12 bg-white dark:bg-[#1E2028] border border-[#EAE5DC] dark:border-[#8C9DA8]/20 rounded-xl p-6 shadow-card-light dark:shadow-elevation-dark-low flex flex-col justify-between">
              {/* Header & Tier Legend Key */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-[#EAE5DC] dark:border-[#8C9DA8]/15 pb-4 gap-3">
                <div>
                  <h3 className="text-xs font-sans font-semibold uppercase tracking-[0.14em] text-[#6E7781] dark:text-[#8C9DA8]">
                    GROUP ESG PILLAR AVERAGES
                  </h3>
                  <p className="text-[11px] text-[#6E7781] dark:text-[#8C9DA8] font-light mt-0.5">
                    Hover or focus any gauge to reveal its detailed sub-criteria breakdown
                  </p>
                </div>

                {/* Defined Color-to-Tier Legend Key */}
                <div className="flex flex-wrap items-center gap-3 text-[10px] font-sans">
                  <div className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#556B55]" />
                    <span className="text-[#1A1F26] dark:text-[#FAF8F5] font-medium">Leader (80+)</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#6F848F]" />
                    <span className="text-[#1A1F26] dark:text-[#FAF8F5] font-medium">Advanced (70–79)</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#A89C82]" />
                    <span className="text-[#1A1F26] dark:text-[#FAF8F5] font-medium">Emerging (50–69)</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#B85333]" />
                    <span className="text-[#1A1F26] dark:text-[#FAF8F5] font-medium">Foundational (&lt;50)</span>
                  </div>
                </div>
              </div>

              <div className="varna-grp-esg-dials grid grid-cols-2 sm:grid-cols-4 gap-6 py-6 text-center">
                {pillars.map((p) => {
                  const body = (
                    <div className="flex flex-col items-center space-y-2 p-3 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 transition-colors group/gauge">
                      {p.score !== null ? (
                        <RadialGauge value={p.score} label="" pillarKey={p.key} size={95} strokeWidth={9} />
                      ) : (
                        <div className="h-[95px] flex items-center justify-center text-xs text-[#6E7781] dark:text-[#8C9DA8]">{NO_DATA}</div>
                      )}
                      <span className={`text-xs font-sans font-semibold ${p.text}`}>
                        {p.label} ({p.range})
                      </span>
                      <span className={`text-[10px] ${p.chip} px-2 py-0.5 rounded font-mono font-medium`}>
                        {pillarLabel(p.score)}
                      </span>
                    </div>
                  );
                  return p.score === null ? (
                    <div key={p.key}>{body}</div>
                  ) : (
                    <PillarBreakdownHoverCard
                      key={p.key}
                      pillarLabel={p.label}
                      pillarScore={p.score}
                      pillarKey={p.key}
                      color={p.color}
                      scores={summary.subCriteria}
                    >
                      {body}
                    </PillarBreakdownHoverCard>
                  );
                })}
              </div>

              <div className="text-[10px] text-[#6E7781] dark:text-[#8C9DA8] text-center border-t border-[#EAE5DC] dark:border-[#8C9DA8]/15 pt-3 font-mono">
                Weighted composite score calculated across all active partner relationships and verified audit documents
              </div>
            </div>
          </section>

          {/* ── Hotel Leaderboard ────────────────────────────────────────── */}
          <section className="varna-grp-leaderboard-section w-full">
            <div className="w-full space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-sans font-semibold uppercase tracking-[0.14em] text-[#1A1F26] dark:text-[#FAF8F5]">
                    HOTEL-LEVEL LEADERBOARD
                  </h3>
                  <p className="text-xs text-[#6E7781] dark:text-[#8C9DA8] font-light">
                    Property performance, procurement spend, carbon footprint, and Varna ESG pillar scores (click header to sort)
                  </p>
                </div>

                <div className="relative w-full sm:w-64">
                  <Search className="w-3.5 h-3.5 text-[#6E7781] dark:text-[#8C9DA8] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Filter property or city..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="w-full bg-white dark:bg-[#1E2028] border border-[#EAE5DC] dark:border-[#8C9DA8]/20 pl-9 pr-3 py-1.5 text-xs text-[#1A1F26] dark:text-[#FAF8F5] placeholder-[#6E7781]/60 rounded-lg focus:outline-none focus:border-[#B85333] transition-colors"
                  />
                </div>
              </div>

              <LeaderboardTable hotels={filteredHotels} groupAvgScore={summary.avgVarnaScore} />
            </div>
          </section>

          {/* ── Spend & Tier Distributions + Editorial Quote Card ──────────────────────────────────── */}
          <section className="varna-grp-charts-grid grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* SPEND BY SUPPLIER BAND DONUT CHART */}
            <div className="bg-white dark:bg-[#1E2028] border border-[#EAE5DC] dark:border-[#8C9DA8]/20 rounded-xl p-6 shadow-card-light dark:shadow-elevation-dark-low flex flex-col justify-between">
              <div className="border-b border-[#EAE5DC] dark:border-[#8C9DA8]/15 pb-3 flex items-center justify-between">
                <h3 className="text-xs font-sans font-semibold uppercase tracking-[0.14em] text-[#6E7781] dark:text-[#8C9DA8]">
                  GROUP SPEND BY SUPPLIER BAND
                </h3>
              </div>

              <div className="h-52 w-full relative py-2">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={spendByBand}
                      cx="50%"
                      cy="50%"
                      innerRadius={55}
                      outerRadius={75}
                      paddingAngle={3}
                      dataKey="spend"
                      nameKey="band"
                    >
                      {spendByBand.map((entry: SupplierBandSpend, index: number) => (
                        <Cell key={`cell-${index}`} fill={entry.color} stroke="transparent" />
                      ))}
                    </Pie>
                    <RechartsTooltip
                      formatter={(val: any) => [formatLakhs(Number(val)), "Spend"]}
                      contentStyle={{
                        backgroundColor: "#1E2028",
                        borderColor: "rgba(140, 157, 168, 0.2)",
                        color: "#FAF8F5",
                        fontSize: "12px",
                        borderRadius: "8px",
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                  <span className="text-lg font-sans font-bold text-[#1A1F26] dark:text-[#FAF8F5]">
                    {formatLakhs(summary.totalSpend)}
                  </span>
                  <span className="text-[9px] uppercase tracking-wider text-[#6E7781] dark:text-[#8C9DA8]">
                    Sustainable Spend
                  </span>
                </div>
              </div>

              <div className="space-y-1.5 pt-3 border-t border-[#EAE5DC] dark:border-[#8C9DA8]/15 text-xs font-sans">
                {spendByBand.map((b: SupplierBandSpend) => (
                  <div key={b.band} className="flex items-center justify-between text-[11px]">
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: b.color }} />
                      <span className="text-[#6E7781] dark:text-[#8C9DA8]">{b.band}</span>
                    </div>
                    <span className="font-mono text-[#1A1F26] dark:text-[#FAF8F5] font-semibold">
                      {b.percentage}%
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* SUPPLIER TIER DISTRIBUTION BAR CHART */}
            <div className="bg-white dark:bg-[#1E2028] border border-[#EAE5DC] dark:border-[#8C9DA8]/20 rounded-xl p-6 shadow-card-light dark:shadow-elevation-dark-low flex flex-col justify-between">
              <div className="border-b border-[#EAE5DC] dark:border-[#8C9DA8]/15 pb-3 flex items-center justify-between">
                <h3 className="text-xs font-sans font-semibold uppercase tracking-[0.14em] text-[#6E7781] dark:text-[#8C9DA8]">
                  PARTNER TIER DISTRIBUTION
                </h3>
              </div>

              <div className="h-52 w-full py-2">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={tierDistribution} margin={{ top: 15, right: 10, left: -25, bottom: 0 }}>
                    <XAxis
                      dataKey="tier"
                      stroke="#6E7781"
                      fontSize={11}
                      tickLine={false}
                      axisLine={{ stroke: "rgba(140, 157, 168, 0.2)" }}
                    />
                    <YAxis
                      stroke="#6E7781"
                      fontSize={11}
                      allowDecimals={false}
                      tickLine={false}
                      axisLine={{ stroke: "rgba(140, 157, 168, 0.2)" }}
                    />
                    <RechartsTooltip
                      formatter={(val: any) => [`${val} suppliers`, "Count"]}
                      contentStyle={{
                        backgroundColor: "#1E2028",
                        borderColor: "rgba(140, 157, 168, 0.2)",
                        color: "#FAF8F5",
                        fontSize: "12px",
                        borderRadius: "8px",
                      }}
                    />
                    <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                      {tierDistribution.map((entry: SupplierTierCount, index: number) => (
                        <Cell key={`bar-tier-${index}`} fill={entry.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="pt-3 border-t border-[#EAE5DC] dark:border-[#8C9DA8]/15 flex items-center justify-between flex-wrap gap-2 text-[10px] font-mono text-[#6E7781] dark:text-[#8C9DA8]">
                {tierDistribution.length > 0
                  ? tierDistribution.map((t) => <span key={t.tier}>{t.tier} ({t.count})</span>)
                  : <span>{NO_DATA}</span>}
              </div>
            </div>

            {/* EDITORIAL MAGAZINE PULL-QUOTE CARD */}
            <div className="bg-gradient-to-br from-[#FAF8F5] via-[#F4EFEA] to-[#EAE5DC] dark:from-[#1E2028] dark:via-[#191B22] dark:to-[#121316] border border-[#EAE5DC] dark:border-[#8C9DA8]/25 rounded-xl p-6 shadow-md flex flex-col justify-between relative overflow-hidden group">
              <Quote className="w-16 h-16 text-[#B85333]/15 dark:text-[#B85333]/25 absolute -top-3 -left-3 pointer-events-none rotate-12" />

              <div className="space-y-4 relative z-10 pt-4">
                <div className="text-[10px] uppercase font-sans font-bold tracking-[0.22em] text-[#B85333] flex items-center gap-1.5">

                  <span>SUSTAINABLE LUXURY VISION</span>
                </div>
                <blockquote className="font-serif text-2xl lg:text-3xl text-[#1A1F26] dark:text-[#FAF8F5] leading-snug font-normal italic tracking-tight">
                  &ldquo;Responsible hospitality creates stronger places and enduring cultural heritage.&rdquo;
                </blockquote>
              </div>

              <div className="pt-6 relative z-10 border-t border-[#1A1F26]/15 dark:border-white/15 flex items-center justify-between font-sans">
                <span className="text-xs uppercase font-bold tracking-[0.2em] text-[#1A1F26] dark:text-[#FAF8F5]">
                  VARNA COLLECTIVE
                </span>
                <span className="text-[10px] font-mono text-[#6E7781] dark:text-[#8C9DA8]">
                  {summary.parentGroup}
                </span>
              </div>

              <div className="absolute -bottom-10 -right-10 w-40 h-40 rounded-full bg-[#B85333]/10 dark:bg-[#B85333]/15 blur-2xl pointer-events-none" />
            </div>
          </section>
        </div>
      </div>
    </DateRangeProvider>
  );
}
