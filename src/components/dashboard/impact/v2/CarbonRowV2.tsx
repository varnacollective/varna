"use client";

import { motion } from "framer-motion";
import Image from "next/image";
import { Leaf, Trees, Info } from "lucide-react";

interface CarbonRowV2Props {
  /** CO₂e avoided from the database; null when there is no data yet. */
  totalCO2eAvoidedKg: number | null;
}

export default function CarbonRowV2({ totalCO2eAvoidedKg }: CarbonRowV2Props) {
  const kgPerTree = 22; // US EPA standard: 1 mature tree absorbs ~22 kg CO2e/year
  const avoidedKg = totalCO2eAvoidedKg !== null && totalCO2eAvoidedKg > 0 ? totalCO2eAvoidedKg : null;
  const treeCount = avoidedKg !== null ? Math.round(avoidedKg / kgPerTree) : null;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mb-6 items-stretch">
      {/* 7 Cols: Impact2 Visual Image Card */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
        className="
          lg:col-span-7
          rounded-[24px] overflow-hidden relative min-h-[380px]
          border border-black/[0.07] dark:border-white/[0.12] shadow-sm
          bg-[#1F1B16] group flex flex-col justify-between p-6 lg:p-8
        "
      >
        <Image
          src="/assets/Impact2.svg"
          alt="Bathroom shelf with amber bottles visual"
          fill
          loading="lazy"
          sizes="(max-width: 768px) 100vw, (max-width: 1200px) 40vw, 33vw"
          className="object-cover rounded-[24px] object-[50%_45%] transition-transform duration-700 group-hover:scale-[1.03] dark:brightness-90"
        />

        {/* Gradient Scrim */}
        <div className="absolute inset-0 bg-gradient-to-tr from-black/40 via-transparent to-black/30 pointer-events-none rounded-[24px]" />

        {/* Overlaid Top-Right Soft Wash Card with 3 Script Lines */}

      </motion.div>

      {/* 5 Cols: Carbon Impact Card */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
        className="
          lg:col-span-5
          bg-white dark:bg-[#20242B]
          border border-black/[0.07] dark:border-white/[0.08]
          shadow-[0_1px_2px_rgba(31,27,22,0.04),0_8px_24px_rgba(31,27,22,0.06)]
          dark:shadow-none dark:border-t-white/[0.12]
          rounded-[24px] p-6 lg:p-8
          flex flex-col justify-between h-full w-full
          hover:border-[#7D3F1E]/30 dark:hover:border-[#E07A57]/40 transition-colors duration-200
        "
      >
        <div>
          {/* Header Row */}
          <div className="pb-4 border-b border-black/[0.07] dark:border-white/[0.08]">
            <h2 className="text-xl lg:text-[22px] font-medium text-[#1F1B16] dark:text-[#F3EFE7] tracking-tight">
              Carbon Impact
            </h2>
            <p className="text-xs text-[#6F6A61] dark:text-[#9A948A] mt-1 font-normal">
              Estimated CO₂e avoided via circular procurement
            </p>
          </div>

          {/* 2 Stat Blocks Side-by-Side */}
          <div className="grid grid-cols-2 gap-4 py-5 border-b border-black/[0.07] dark:border-white/[0.08]">
            {/* Stat Block 1: Emissions avoided */}
            <div>
              <div className="flex items-center gap-2 mb-1">
                <div className="w-7 h-7 rounded-full bg-[#55705A]/15 dark:bg-[#9DB4A0]/20 flex items-center justify-center text-[#55705A] dark:text-[#9DB4A0]">
                  <Leaf className="w-3.5 h-3.5" strokeWidth={1.8} />
                </div>
                <span className="text-[10px] uppercase tracking-[0.14em] font-semibold text-[#6F6A61] dark:text-[#9A948A]">
                  Emissions avoided
                </span>
              </div>
              <div className="text-2xl lg:text-3xl font-light text-[#1F1B16] dark:text-[#F3EFE7] tracking-tight tabular-nums flex items-baseline gap-1">
                {avoidedKg !== null ? (
                  <>
                    <span>{avoidedKg.toLocaleString("en-US")}</span>
                    <span className="text-xs font-normal text-[#6F6A61] dark:text-[#9A948A]">KG</span>
                  </>
                ) : (
                  <div>
                    <span className="text-xl text-[#6F6A61] dark:text-[#9A948A]">No data yet</span>
                  </div>
                )}
              </div>
            </div>

            {/* Stat Block 2: Tree equivalent */}
            <div className="border-l border-black/[0.07] dark:border-white/[0.08] pl-4">
              <div className="flex items-center gap-2 mb-1">
                <div className="w-7 h-7 rounded-full bg-[#55705A]/15 dark:bg-[#9DB4A0]/20 flex items-center justify-center text-[#55705A] dark:text-[#9DB4A0]">
                  <Trees className="w-3.5 h-3.5" strokeWidth={1.8} />
                </div>
                <span className="text-[10px] uppercase tracking-[0.14em] font-semibold text-[#6F6A61] dark:text-[#9A948A]">
                  Tree equivalent
                </span>
              </div>
              <div className="text-2xl lg:text-3xl font-light text-[#1F1B16] dark:text-[#F3EFE7] tracking-tight tabular-nums">
                {treeCount !== null ? treeCount : <span className="text-xl text-[#6F6A61] dark:text-[#9A948A]">No data yet</span>}
              </div>
              {treeCount !== null && (
                <span className="text-[11px] text-[#6F6A61] dark:text-[#9A948A] font-normal block">mature trees a year</span>
              )}
            </div>
          </div>

        </div>

        {/* Methodology Attribution */}
        <div className="pt-3 mt-4 border-t border-black/[0.07] dark:border-white/[0.08]">
          <p className="text-[10px] text-[#9A948A] leading-tight font-normal">
            Estimated from circular procurement baseline. EPA factor: 22 kg CO₂e/tree/yr.
          </p>
        </div>
      </motion.div>
    </div>
  );
}
