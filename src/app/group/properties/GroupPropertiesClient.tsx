"use client";

import React, { useState, useMemo } from "react";
import Link from "next/link";
import {
  Building2,
  Search,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Star,
  ShieldCheck,
  MapPin,
  TrendingUp,
  Award,
  Sparkles,
  Download,
  ChevronRight,
  ExternalLink,
  CheckCircle2,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";

import type { HotelLeaderboardItem } from "@/types/group-dashboard";
import { NO_DATA, groupBand } from "@/lib/dashboard-values";

type PropertyItem = HotelLeaderboardItem;

type SortField =
  | "rank"
  | "clientName"
  | "varnaScore"
  | "eScore"
  | "sScore"
  | "gScore"
  | "totalSpend"
  | "co2eAvoidedKg"
  | "activeSuppliers";

type SortOrder = "asc" | "desc";

/** The group's hotels, from the database (missing values show "No data yet"). */
export default function GroupPropertiesClient({ properties, groupName }: { properties: PropertyItem[]; groupName: string }) {
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedType, setSelectedType] = useState<string>("All");
  const [sortField, setSortField] = useState<SortField>("varnaScore");
  const [sortOrder, setSortOrder] = useState<SortOrder>("desc");

  const propertyTypes = ["All", ...Array.from(new Set(properties.map((p) => p.propertyType).filter(Boolean))).sort()];

  const filteredAndSortedProperties = useMemo(() => {
    const result = properties.filter((item) => {
      const matchesSearch =
        item.clientName.toLowerCase().includes(searchQuery.toLowerCase()) ||
        item.city.toLowerCase().includes(searchQuery.toLowerCase()) ||
        item.country.toLowerCase().includes(searchQuery.toLowerCase());

      const matchesType = selectedType === "All" || item.propertyType === selectedType;

      return matchesSearch && matchesType;
    });

    result.sort((a, b) => {
      let valA: any = a[sortField as keyof PropertyItem];
      let valB: any = b[sortField as keyof PropertyItem];

      if (sortField === "rank") {
        valA = a.varnaScore;
        valB = b.varnaScore;
      }

      if (typeof valA === "string") {
        return sortOrder === "asc"
          ? valA.localeCompare(valB)
          : valB.localeCompare(valA);
      }

      // Missing values sort last
      valA = valA ?? -1;
      valB = valB ?? -1;
      return sortOrder === "asc" ? valA - valB : valB - valA;
    });

    return result;
  }, [properties, searchQuery, selectedType, sortField, sortOrder]);

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortOrder((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      setSortOrder("desc");
    }
  };

  const renderSortIndicator = (field: SortField) => {
    if (sortField !== field) {
      return <ArrowUpDown className="w-3 h-3 text-[#6E7781]/40 group-hover:text-[#B85333] transition-colors" />;
    }
    return sortOrder === "asc" ? (
      <ArrowUp className="w-3 h-3 text-[#B85333]" />
    ) : (
      <ArrowDown className="w-3 h-3 text-[#B85333]" />
    );
  };

  const formatLakhs = (amount: number | null) => {
    if (amount === null) return NO_DATA;
    if (amount >= 10000000) {
      return `₹${(amount / 10000000).toFixed(2)} Cr`;
    }
    if (amount >= 100000) {
      return `₹${(amount / 100000).toFixed(1)}L`;
    }
    return `₹${amount.toLocaleString("en-IN")}`;
  };

  const formatUsd = (amountInr: number | null) => {
    if (amountInr === null) return "";
    const usd = amountInr / 83;
    if (usd >= 1000000) return `$${(usd / 1000000).toFixed(2)}M`;
    if (usd >= 1000) return `$${(usd / 1000).toFixed(1)}K`;
    return `$${Math.round(usd)}`;
  };

  const spends = properties.map((p) => p.totalSpend).filter((v): v is number => v !== null);
  const scores = properties.map((p) => p.varnaScore).filter((v): v is number => v !== null);
  const totalPortfolioSpendInr = spends.length > 0 ? spends.reduce((a, b) => a + b, 0) : null;
  const avgVarnaScore = scores.length > 0 ? (scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(1) : null;
  const varnaLeaderCount = scores.filter((s) => s >= 80).length;

  return (
    <div className="p-6 md:p-8 space-y-6 max-w-[1400px] mx-auto font-sans">
      {/* Header */}
      <header className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#EAE5DC] dark:border-[#8C9DA8]/15 pb-5">
        <div>
          <div className="text-[10px] font-sans font-semibold uppercase tracking-[0.22em] text-[#B85333] dark:text-[#D4705A] mb-1 flex items-center gap-1.5">
            <Building2 className="w-3.5 h-3.5" />
            <span>GROUP PORTFOLIO LEADERBOARD</span>
          </div>
          <h1 className="font-sans text-3xl sm:text-4xl font-medium tracking-tight text-[#1A1F26] dark:text-[#FAF8F5] uppercase">
            Hotel-Level Leaderboard
          </h1>
          <p className="text-xs text-[#6E7781] dark:text-[#8C9DA8] mt-1 font-light max-w-2xl leading-relaxed">
            Comparative performance, verified ESG metrics, ethical procurement spend, and carbon abatement across all {properties.length} {groupName ? `${groupName} ` : ""}properties.
          </p>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            onClick={() => window.print()}
            className="flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-sans font-medium bg-white dark:bg-[#1E2028] border border-[#EAE5DC] dark:border-[#8C9DA8]/20 text-[#1A1F26] dark:text-[#FAF8F5] hover:border-[#B85333]/40 transition-all cursor-pointer shadow-xs active:scale-95"
          >
            <Download className="w-3.5 h-3.5 text-[#6F848F]" />
            <span>Export Report</span>
          </button>
        </div>
      </header>

      {/* Summary KPI Cards Bar with Uniform Currency & Deltas */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-[#1E2028] border border-[#EAE5DC] dark:border-[#8C9DA8]/20 rounded-xl p-4 shadow-card-light dark:shadow-elevation-dark-low flex flex-col justify-between">
          <span className="text-[10px] font-sans uppercase tracking-widest text-[#6E7781] dark:text-[#8C9DA8] font-medium block mb-1">
            Total Properties
          </span>
          <div className="flex items-baseline justify-between mt-1">
            <span className="text-2xl sm:text-3xl font-sans font-medium text-[#1A1F26] dark:text-[#FAF8F5]">
              {properties.length}
            </span>
          </div>
        </div>

        <div className="bg-white dark:bg-[#1E2028] border border-[#EAE5DC] dark:border-[#8C9DA8]/20 rounded-xl p-4 shadow-card-light dark:shadow-elevation-dark-low flex flex-col justify-between">
          <span className="text-[10px] font-sans uppercase tracking-widest text-[#6E7781] dark:text-[#8C9DA8] font-medium block mb-1">
            Sutra Verified Score
          </span>
          <div className="flex items-baseline justify-between mt-1">
            {avgVarnaScore !== null ? (
              <span className="text-2xl sm:text-3xl font-sans font-medium text-[#B85333] dark:text-[#D4705A]">
                {avgVarnaScore} <span className="text-xs font-light text-[#6E7781]">/ 100</span>
              </span>
            ) : (
              <span className="text-sm text-[#6E7781] dark:text-[#8C9DA8]">{NO_DATA}</span>
            )}

          </div>
        </div>

        {/* Unified Primary INR Currency with Subtext USD */}
        <div className="bg-white dark:bg-[#1E2028] border border-[#EAE5DC] dark:border-[#8C9DA8]/20 rounded-xl p-4 shadow-card-light dark:shadow-elevation-dark-low flex flex-col justify-between">
          <span className="text-[10px] font-sans uppercase tracking-widest text-[#6E7781] dark:text-[#8C9DA8] font-medium block mb-1">
            Portfolio Spend
          </span>
          <div className="flex items-baseline justify-between mt-1">
            <span className="text-2xl sm:text-3xl font-sans font-medium text-[#1A1F26] dark:text-[#FAF8F5]">
              {formatLakhs(totalPortfolioSpendInr)}
            </span>
            <span className="text-xs text-[#6F848F] font-mono font-medium">
              {formatUsd(totalPortfolioSpendInr)}
            </span>
          </div>
        </div>

        <div className="bg-white dark:bg-[#1E2028] border border-[#EAE5DC] dark:border-[#8C9DA8]/20 rounded-xl p-4 shadow-card-light dark:shadow-elevation-dark-low flex flex-col justify-between">
          <span className="text-[10px] font-sans uppercase tracking-widest text-[#6E7781] dark:text-[#8C9DA8] font-medium block mb-1">
            Varna Leaders
          </span>
          <div className="flex items-baseline justify-between mt-1">
            <span className="text-2xl sm:text-3xl font-sans font-medium text-[#556B55] dark:text-[#738678]">
              {varnaLeaderCount} <span className="text-xs font-light text-[#6E7781]">/ {properties.length}</span>
            </span>
            <span className="text-[10px] bg-[#556B55]/15 text-[#556B55] dark:text-[#738678] px-2 py-0.5 rounded font-mono font-semibold flex items-center gap-1 border border-[#556B55]/30">
              <Star className="w-2.5 h-2.5 fill-current" /> 80+
            </span>
          </div>
        </div>
      </div>

      {/* Toolbar: Search & Contrast-Compliant Filter Chips */}
      <div className="sticky top-0 z-20 bg-white/95 dark:bg-[#18191D]/95 backdrop-blur-md p-4 rounded-xl border border-[#EAE5DC] dark:border-[#8C9DA8]/20 shadow-md flex flex-col md:flex-row items-center justify-between gap-4">
        {/* Search Bar */}
        <div className="relative w-full md:w-80">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#6E7781] dark:text-[#8C9DA8]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter properties by name or location..."
            className="w-full pl-10 pr-4 py-2 text-xs font-sans rounded-lg bg-[#FAF8F5] dark:bg-[#22252B] border border-[#EAE5DC] dark:border-[#8C9DA8]/20 text-[#1A1F26] dark:text-[#FAF8F5] focus:outline-none focus:border-[#B85333] transition-colors"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery("")}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-[#6E7781] hover:text-[#1A1F26] cursor-pointer"
            >
              Clear
            </button>
          )}
        </div>

        {/* Filter Chips with High Contrast Active & Hover States */}
        <div className="flex items-center gap-1.5 overflow-x-auto w-full md:w-auto no-scrollbar pb-1 md:pb-0">
          {propertyTypes.map((type) => {
            const isActive = selectedType === type;
            return (
              <button
                key={type}
                onClick={() => setSelectedType(type)}
                className={`px-3 py-1.5 rounded-lg text-xs font-sans transition-all shrink-0 cursor-pointer ${isActive
                  ? "bg-[#B85333] text-white font-semibold shadow-xs"
                  : "bg-[#FAF8F5] dark:bg-[#22252B] text-[#1A1F26] dark:text-[#FAF8F5] hover:bg-[#EAE5DC] dark:hover:bg-[#2A2D34] border border-[#EAE5DC] dark:border-[#8C9DA8]/30 font-medium"
                  }`}
              >
                {type}
              </button>
            );
          })}
        </div>
      </div>

      {/* Leaderboard Table with Styled Avatars, Sparkline ESG Bars & Details Affordance */}
      <div className="bg-white dark:bg-[#1E2028] rounded-xl border border-[#EAE5DC] dark:border-[#8C9DA8]/20 shadow-card-light dark:shadow-elevation-dark-low overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[950px]">
            <thead>
              <tr className="bg-[#FAF8F5] dark:bg-[#22252B] border-b border-[#EAE5DC] dark:border-[#8C9DA8]/20 text-[10px] uppercase font-sans font-semibold tracking-wider text-[#6E7781] dark:text-[#8C9DA8]">
                <th className="py-3.5 px-4 w-12 text-center">Rank</th>
                <th
                  onClick={() => handleSort("clientName")}
                  className="py-3.5 px-4 cursor-pointer group hover:text-[#B85333] transition-colors"
                >
                  <div className="flex items-center gap-1.5">
                    <span>Property Name &amp; Location</span>
                    {renderSortIndicator("clientName")}
                  </div>
                </th>
                <th
                  onClick={() => handleSort("varnaScore")}
                  className="py-3.5 px-4 cursor-pointer group hover:text-[#B85333] transition-colors text-right"
                >
                  <div className="flex items-center justify-end gap-1.5">
                    <span>Varna Score</span>
                    {renderSortIndicator("varnaScore")}
                  </div>
                </th>
                <th className="py-3.5 px-4 text-center">E / S / G Breakdown</th>
                <th
                  onClick={() => handleSort("totalSpend")}
                  className="py-3.5 px-4 cursor-pointer group hover:text-[#B85333] transition-colors text-right"
                >
                  <div className="flex items-center justify-end gap-1.5">
                    <span>Sustainable Spend</span>
                    {renderSortIndicator("totalSpend")}
                  </div>
                </th>
                <th
                  onClick={() => handleSort("co2eAvoidedKg")}
                  className="py-3.5 px-4 cursor-pointer group hover:text-[#B85333] transition-colors text-right"
                >
                  <div className="flex items-center justify-end gap-1.5">
                    <span>CO₂e Avoided</span>
                    {renderSortIndicator("co2eAvoidedKg")}
                  </div>
                </th>
                <th className="py-3.5 px-4 text-center">Suppliers</th>
                <th className="py-3.5 px-4 text-center">Status</th>
                <th className="py-3.5 px-4 text-center">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAE5DC] dark:divide-[#8C9DA8]/15 font-sans">
              <AnimatePresence>
                {filteredAndSortedProperties.map((prop, idx) => {
                  const isLeader = prop.varnaScore !== null && prop.varnaScore >= 80;
                  const rank = idx + 1;

                  // Brand Monogram Avatar colors
                  const avatarColorClass =
                    rank === 1
                      ? "bg-[#D4AF37]/20 text-[#D4AF37] border-[#D4AF37]/40"
                      : rank === 2
                        ? "bg-[#A89C82]/20 text-[#A89C82] border-[#A89C82]/40"
                        : rank === 3
                          ? "bg-[#B85333]/20 text-[#B85333] border-[#B85333]/40"
                          : "bg-[#6F848F]/20 text-[#6F848F] border-[#6F848F]/40";

                  return (
                    <motion.tr
                      key={prop.clientId}
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.2, delay: idx * 0.02 }}
                      className="hover:bg-[#FAF8F5] dark:hover:bg-[#22252B]/60 transition-colors group cursor-pointer"
                    >
                      {/* Rank */}
                      <td className="py-4 px-4 text-center font-mono text-xs font-semibold text-[#6E7781] dark:text-[#8C9DA8]">
                        {rank === 1 ? (
                          <span className="w-6 h-6 rounded-full bg-[#D4AF37]/20 text-[#D4AF37] border border-[#D4AF37]/40 flex items-center justify-center text-xs mx-auto font-bold">
                            1
                          </span>
                        ) : rank === 2 ? (
                          <span className="w-6 h-6 rounded-full bg-[#A89C82]/20 text-[#A89C82] border border-[#A89C82]/40 flex items-center justify-center text-xs mx-auto font-bold">
                            2
                          </span>
                        ) : rank === 3 ? (
                          <span className="w-6 h-6 rounded-full bg-[#B85333]/20 text-[#B85333] border border-[#B85333]/40 flex items-center justify-center text-xs mx-auto font-bold">
                            3
                          </span>
                        ) : (
                          `#${rank}`
                        )}
                      </td>

                      {/* Property Name & Location with Brand Monogram Badge */}
                      <td className="py-4 px-4">
                        <div className="flex items-center gap-3">
                          <div className={`w-9 h-9 rounded-lg border flex items-center justify-center font-bold text-xs shrink-0 shadow-xs ${avatarColorClass}`}>
                            {prop.clientName.split(" ").map(n => n[0]).slice(0, 2).join("")}
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-semibold text-[#1A1F26] dark:text-[#FAF8F5] group-hover:text-[#B85333] transition-colors">
                                {prop.clientName}
                              </span>
                              {isLeader && (
                                <span className="inline-flex items-center gap-1 text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#556B55]/15 text-[#556B55] dark:text-[#738678] border border-[#556B55]/30">
                                  <Star className="w-2.5 h-2.5 fill-current" /> Leader
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-2 text-[11px] text-[#6E7781] dark:text-[#8C9DA8] font-light mt-0.5">
                              <MapPin className="w-3 h-3 text-[#6F848F]" />
                              <span>
                                {[prop.city, prop.country].filter(Boolean).join(", ") || NO_DATA}
                              </span>
                              <span>&bull;</span>
                              <span className="italic">{prop.propertyType}</span>
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Varna Score Pill */}
                      <td className="py-4 px-4 text-right">
                        <div className="text-base font-sans font-bold text-[#1A1F26] dark:text-[#FAF8F5] tracking-tight">
                          {prop.varnaScore !== null ? (
                            <>
                              {prop.varnaScore.toFixed(1)}
                              <span className="text-xs font-light text-[#6E7781]"> /100</span>
                            </>
                          ) : (
                            <span className="text-xs font-normal text-[#6E7781]">{NO_DATA}</span>
                          )}
                        </div>
                      </td>

                      {/* ESG Breakdown Micro Bars */}
                      <td className="py-4 px-4">
                        <div className="flex items-center justify-center gap-2 font-mono text-[11px]">
                          <div className="flex flex-col items-center gap-0.5" title={`Environmental: ${prop.eScore}`}>
                            <span className="text-[9px] text-[#738678] font-bold">E:{prop.eScore !== null ? prop.eScore.toFixed(0) : "-"}</span>
                            <div className="w-8 h-1 bg-[#738678]/20 rounded-full overflow-hidden">
                              <div className="h-full bg-[#738678] rounded-full" style={{ width: `${prop.eScore ?? 0}%` }} />
                            </div>
                          </div>

                          <div className="flex flex-col items-center gap-0.5" title={`Social: ${prop.sScore}`}>
                            <span className="text-[9px] text-[#B85333] font-bold">S:{prop.sScore !== null ? prop.sScore.toFixed(0) : "-"}</span>
                            <div className="w-8 h-1 bg-[#B85333]/20 rounded-full overflow-hidden">
                              <div className="h-full bg-[#B85333] rounded-full" style={{ width: `${prop.sScore ?? 0}%` }} />
                            </div>
                          </div>

                          <div className="flex flex-col items-center gap-0.5" title={`Governance: ${prop.gScore}`}>
                            <span className="text-[9px] text-[#6F848F] font-bold">G:{prop.gScore !== null ? prop.gScore.toFixed(0) : "-"}</span>
                            <div className="w-8 h-1 bg-[#6F848F]/20 rounded-full overflow-hidden">
                              <div className="h-full bg-[#6F848F] rounded-full" style={{ width: `${prop.gScore ?? 0}%` }} />
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Total Spend */}
                      <td className="py-4 px-4 text-right">
                        <div className="text-xs font-mono font-bold text-[#1A1F26] dark:text-[#FAF8F5]">
                          {formatLakhs(prop.totalSpend)}
                        </div>
                        <div className="text-[10px] text-[#6E7781] font-light mt-0.5">
                          {formatUsd(prop.totalSpend)} &bull; {prop.totalOrders ?? "-"} Orders
                        </div>
                      </td>

                      {/* CO2e Avoided */}
                      <td className="py-4 px-4 text-right">
                        <div className="text-xs font-mono font-bold text-[#556B55] dark:text-[#738678]">
                          {prop.co2eAvoidedKg !== null ? `${prop.co2eAvoidedKg.toLocaleString()} kg` : NO_DATA}
                        </div>
                        <div className="text-[10px] text-[#6E7781] font-light mt-0.5">
                          {prop.treesEquivalent ?? "-"} Trees Planted
                        </div>
                      </td>

                      {/* Active Suppliers */}
                      <td className="py-4 px-4 text-center">
                        <div className="text-xs font-mono text-[#1A1F26] dark:text-[#FAF8F5] font-semibold">
                          {prop.activeSuppliers ?? "-"} Active
                        </div>
                        {(prop.varnaLeaders ?? 0) > 0 && (
                          <div className="text-[10px] text-[#556B55] dark:text-[#738678] font-bold mt-0.5">
                            {prop.varnaLeaders} Leader
                          </div>
                        )}
                      </td>

                      {/* Status */}
                      <td className="py-4 px-4 text-center">
                        {isLeader ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded bg-[#556B55]/15 text-[#556B55] dark:text-[#738678] border border-[#556B55]/30">
                            <ShieldCheck className="w-3 h-3" /> Leader
                          </span>
                        ) : prop.varnaScore !== null ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded bg-[#6F848F]/15 text-[#6F848F] dark:text-[#96AAB4] border border-[#6F848F]/30">
                            <CheckCircle2 className="w-3 h-3" /> {groupBand(prop.varnaScore)}
                          </span>
                        ) : (
                          <span className="text-[10px] text-[#6E7781] dark:text-[#8C9DA8]">{NO_DATA}</span>
                        )}
                      </td>

                      {/* Action: View Dashboard */}
                      <td className="py-4 px-4 text-center" onClick={(e) => e.stopPropagation()}>
                        <Link
                          href={`/dashboard?clientId=${prop.clientId}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-sans font-semibold border border-[#B85333]/30 text-[#B85333] hover:bg-[#B85333] hover:text-white dark:border-[#D4705A]/40 dark:text-[#D4705A] dark:hover:bg-[#B85333] dark:hover:text-white transition-all shadow-xs shrink-0 whitespace-nowrap cursor-pointer"
                        >
                          <span>View Dashboard</span>
                          <ExternalLink className="w-3 h-3" />
                        </Link>
                      </td>
                    </motion.tr>
                  );
                })}
              </AnimatePresence>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
