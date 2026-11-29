"use client";

import { Leaf, Trees, Car, Users, Download, Award, Heart } from "lucide-react";
import ProgressRing from "@/components/ui/ProgressRing";
import PillarBreakdownHoverCard from "@/components/ui/PillarBreakdownHoverCard";
import { NO_DATA, formatCount } from "@/lib/dashboard-values";
import type { GroupSummaryData } from "@/types/group-dashboard";

const PILLARS = [
  { key: "E" as const, label: "Environmental", ring: "Environmental (E1–E6)", color: "#4C7355", field: "avgE" as const },
  { key: "S" as const, label: "Social", ring: "Social Livelihood (S1–S4)", color: "#B85333", field: "avgS" as const },
  { key: "G" as const, label: "Governance", ring: "Governance (G1–G3)", color: "#36424A", field: "avgG" as const },
  { key: "C" as const, label: "Cultural", ring: "Cultural (C1–C3)", color: "#7A3F1E", field: "avgC" as const },
];

const CARD =
  "bg-white dark:bg-[#1E2028] border border-[#EAE5DC] dark:border-[#8C9DA8]/20 rounded-2xl p-6 shadow-card-light dark:shadow-elevation-dark-low";
const TILE = "p-3 rounded-lg bg-[#FAF8F5] dark:bg-[#22252B] border border-[#EAE5DC] dark:border-[#8C9DA8]/20";

/** Group impact page: every number comes from the group's database rows; missing ones say "No data yet". */
export default function GroupImpactClient({ summary }: { summary: GroupSummaryData }) {
  return (
    <div className="p-6 md:p-8 space-y-8 max-w-[1400px] mx-auto font-sans">
      <header className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#EAE5DC] dark:border-[#8C9DA8]/15 pb-5">
        <div>
          <div className="text-[10px] font-sans font-semibold uppercase tracking-[0.22em] text-[#B85333] dark:text-[#D4705A] mb-1 flex items-center gap-1.5">
            <Leaf className="w-3.5 h-3.5 text-[#556B55]" aria-hidden="true" />
            <span>PORTFOLIO SUSTAINABILITY &amp; SOCIAL IMPACT</span>
          </div>
          <h1 className="font-sans text-3xl sm:text-4xl font-medium tracking-tight text-[#1A1F26] dark:text-[#FAF8F5] uppercase">
            Group Impact Analytics
          </h1>
          <p className="text-xs text-[#6E7781] dark:text-[#8C9DA8] mt-1 font-light max-w-2xl leading-relaxed">
            Environmental footprint, social livelihood metrics, governance standards, and carbon abatement across all properties.
          </p>
        </div>

        <button
          type="button"
          onClick={() => window.print()}
          className="flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-sans font-medium bg-white dark:bg-[#1E2028] border border-[#EAE5DC] dark:border-[#8C9DA8]/20 text-[#1A1F26] dark:text-[#FAF8F5] hover:border-[#B85333]/40 transition-all cursor-pointer shadow-xs shrink-0"
        >
          <Download className="w-3.5 h-3.5 text-[#6F848F]" aria-hidden="true" />
          <span>Export ESG Dossier</span>
        </button>
      </header>

      <section className={CARD}>
        <div className="border-b border-[#EAE5DC] dark:border-[#8C9DA8]/15 pb-3 mb-6 flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <Award className="w-4 h-4 text-[#B85333]" aria-hidden="true" />
            <h2 className="text-sm font-sans font-medium uppercase tracking-wider text-[#1A1F26] dark:text-[#FAF8F5]">
              Portfolio ESG &amp; Cultural Pillar Dials
            </h2>
          </div>
          <span className="text-[10px] font-mono text-[#6E7781] dark:text-[#8C9DA8]">
            Hover or focus any dial for sub-criteria breakdown
          </span>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-6 py-2">
          {PILLARS.map((p, idx) => {
            const score = summary[p.field];
            if (score === null) {
              return (
                <div key={p.key} className="flex flex-col items-center justify-center gap-2 p-2 min-h-[160px] text-center">
                  <span className="text-xs text-[#6E7781] dark:text-[#8C9DA8]">{NO_DATA}</span>
                  <span className="text-[11px] font-medium text-[#1A1F26] dark:text-[#FAF8F5]">{p.ring}</span>
                </div>
              );
            }
            return (
              <PillarBreakdownHoverCard
                key={p.key}
                pillarLabel={p.label}
                pillarScore={score}
                pillarKey={p.key}
                color={p.color}
                scores={summary.subCriteria}
              >
                <div className="flex flex-col items-center p-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 transition-colors">
                  <ProgressRing value={score} size={130} strokeWidth={9} color={p.color} label={p.ring} delay={0.1 * (idx + 1)} />
                </div>
              </PillarBreakdownHoverCard>
            );
          })}
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className={`${CARD} flex flex-col justify-between`}>
          <div>
            <div className="flex items-center gap-2 border-b border-[#EAE5DC] dark:border-[#8C9DA8]/15 pb-3 mb-5">
              <Leaf className="w-4 h-4 text-[#738678]" aria-hidden="true" />
              <h3 className="text-sm font-sans font-medium uppercase tracking-wider text-[#1A1F26] dark:text-[#FAF8F5]">
                Carbon Footprint Abatement
              </h3>
            </div>

            <div className="space-y-5">
              <div>
                <span className="text-[10px] font-sans font-semibold uppercase tracking-widest text-[#6E7781] dark:text-[#8C9DA8] block mb-1">
                  Total CO₂e Avoided
                </span>
                {summary.totalCo2eAvoidedKg !== null ? (
                  <div className="text-4xl font-sans font-medium tracking-tight text-[#556B55] dark:text-[#738678]">
                    {formatCount(summary.totalCo2eAvoidedKg)} <span className="text-lg font-light text-[#6E7781]">kg CO₂e</span>
                  </div>
                ) : (
                  <div className="text-lg text-[#6E7781] dark:text-[#8C9DA8]">{NO_DATA}</div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[#EAE5DC] dark:border-[#8C9DA8]/15">
                <div className={`flex items-center gap-3 ${TILE}`}>
                  <div className="w-8 h-8 rounded-full bg-[#556B55]/15 text-[#556B55] flex items-center justify-center shrink-0">
                    <Trees className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <div>
                    <span className="text-base font-mono font-medium text-[#1A1F26] dark:text-[#FAF8F5] block leading-none">
                      {formatCount(summary.treesEquivalent)}
                    </span>
                    <span className="text-[10px] text-[#6E7781] font-light">Trees Planted</span>
                  </div>
                </div>

                <div className={`flex items-center gap-3 ${TILE}`}>
                  <div className="w-8 h-8 rounded-full bg-[#6F848F]/15 text-[#6F848F] flex items-center justify-center shrink-0">
                    <Car className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <div>
                    <span className="text-base font-mono font-medium text-[#1A1F26] dark:text-[#FAF8F5] block leading-none">
                      {formatCount(summary.carKmAvoided)}
                    </span>
                    <span className="text-[10px] text-[#6E7781] font-light">Car Kms Avoided</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-6 pt-4 border-t border-[#EAE5DC] dark:border-[#8C9DA8]/15 flex items-center justify-between gap-2 text-xs text-[#6E7781]">
            <span>Average CO₂ reduction across hotels:</span>
            <span className="font-mono font-semibold text-[#556B55] dark:text-[#738678] bg-[#556B55]/10 px-2 py-0.5 rounded">
              {summary.avgCo2ReductionPct !== null ? `-${summary.avgCo2ReductionPct}%` : NO_DATA}
            </span>
          </div>
        </div>

        <div className={`${CARD} flex flex-col justify-between`}>
          <div>
            <div className="flex items-center gap-2 border-b border-[#EAE5DC] dark:border-[#8C9DA8]/15 pb-3 mb-5">
              <Heart className="w-4 h-4 text-[#B85333]" aria-hidden="true" />
              <h3 className="text-sm font-sans font-medium uppercase tracking-wider text-[#1A1F26] dark:text-[#FAF8F5]">
                Social Livelihood Impact
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-4 rounded-xl bg-[#FAF8F5] dark:bg-[#22252B] border border-[#EAE5DC] dark:border-[#8C9DA8]/20">
                <span className="text-[10px] font-sans font-semibold uppercase tracking-widest text-[#6E7781] dark:text-[#8C9DA8] block mb-1">
                  Women Workforce
                </span>
                <span className="text-sm text-[#6E7781] dark:text-[#8C9DA8]">{NO_DATA}</span>
              </div>

              <div className="p-4 rounded-xl bg-[#FAF8F5] dark:bg-[#22252B] border border-[#EAE5DC] dark:border-[#8C9DA8]/20">
                <span className="text-[10px] font-sans font-semibold uppercase tracking-widest text-[#6E7781] dark:text-[#8C9DA8] block mb-1">
                  Living Wage Ratio
                </span>
                <span className="text-sm text-[#6E7781] dark:text-[#8C9DA8]">{NO_DATA}</span>
              </div>
            </div>

            <div className="mt-5 p-4 rounded-xl bg-[#B85333]/10 border border-[#B85333]/20 flex items-center gap-3">
              <Users className="w-5 h-5 text-[#B85333] shrink-0" aria-hidden="true" />
              <span className="text-sm font-sans font-medium text-[#1A1F26] dark:text-[#FAF8F5]">
                {summary.totalArtisansSupported !== null
                  ? `${formatCount(summary.totalArtisansSupported)} Artisans Supported`
                  : `Artisans Supported: ${NO_DATA}`}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
