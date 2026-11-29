"use client";

import RadialGauge from "@/components/ui/RadialGauge";
import PillarTooltip from "@/components/ui/PillarTooltip";
import PillarBreakdownHoverCard from "@/components/ui/PillarBreakdownHoverCard";
import NoData from "@/components/ui/NoData";
import { PILLAR_DEFINITIONS } from "@/lib/dashboard-types";

interface ImpactPillarsProps {
  eScore: number | null;
  sScore: number | null;
  gScore: number | null;
  cScore?: number | null;
  pillarBreakdown?: Record<string, any>;
  delay?: number;
  compact?: boolean;
  gaugeSize?: number;
  gapClassName?: string;
  className?: string;
}

const PILLAR_CONFIG = [
  { key: "E" as const, label: "Environmental", color: "#4C7355" },
  { key: "S" as const, label: "Social", color: "#B85333" },
  { key: "G" as const, label: "Governance", color: "#36424A" },
  { key: "C" as const, label: "Cultural", color: "#7A3F1E" },
];

export default function ImpactPillars({
  eScore,
  sScore,
  gScore,
  cScore = 0,
  pillarBreakdown,
  delay = 0,
  compact = false,
  gaugeSize,
  gapClassName,
  className,
}: ImpactPillarsProps) {
  const scores: Record<string, number | null> = {
    Environmental: eScore,
    Social: sScore,
    Governance: gScore,
    Cultural: cScore,
  };

  const effectiveGaugeSize = gaugeSize ?? (compact ? 126 : 124);
  const effectiveGap = gapClassName ?? (compact ? "gap-x-4 gap-y-3 sm:gap-x-5" : "gap-6");

  return (
    <div className={`varna-pillars-container grid grid-cols-2 ${effectiveGap} w-full justify-items-center ${compact ? "py-1 max-w-[340px] mx-auto" : "py-2"} ${className || ""}`}>
      {PILLAR_CONFIG.map((pillar, idx) => {
        const score = scores[pillar.label] ?? null;
        const breakdown = pillarBreakdown?.[pillar.label];
        const definition = PILLAR_DEFINITIONS[pillar.label];

        return (
          <div key={pillar.key} className="flex flex-col items-center gap-2">
            {/* Radial Gauge: hover shows sub-pillar breakdown */}
            {score === null ? (
              <div className="flex items-center justify-center text-center" style={{ width: effectiveGaugeSize, height: effectiveGaugeSize }}>
                <NoData className="text-xs" />
              </div>
            ) : (
            <PillarBreakdownHoverCard
              pillarLabel={pillar.label}
              pillarKey={pillar.key}
              pillarScore={breakdown?.pillarScore ?? Math.round(score)}
              criteria={breakdown?.criteria ?? []}
              color={pillar.color}
            >
              <div className="cursor-pointer">
                <RadialGauge
                  value={score}
                  size={effectiveGaugeSize}
                  strokeWidth={7}
                  pillarKey={pillar.key}
                  delay={delay + 0.08 * idx}
                />
              </div>
            </PillarBreakdownHoverCard>
            )}

            {/* Label: hover shows educational tooltip */}
            <PillarTooltip content={definition ?? pillar.label}>
              <span className="text-[11px] font-semibold text-[#1A1F26] dark:text-[#FAF8F5] uppercase tracking-[0.18em] text-center cursor-help hover:text-[#B85333] dark:hover:text-[#E07555] transition-colors duration-200 mt-1">
                {pillar.label}
              </span>
            </PillarTooltip>
          </div>
        );
      })}
    </div>
  );
}
