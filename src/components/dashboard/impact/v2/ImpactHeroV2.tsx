"use client";

import { motion } from "framer-motion";
import Image from "next/image";
import { Calendar } from "lucide-react";
import DateRangeFilter from "@/components/ui/DateRangeFilter";
import ExportButton from "@/components/ExportButton";
import type { DashboardData } from "@/lib/dashboard-types";

interface ImpactHeroV2Props {
  dateRangeText?: string;
  dashboardData?: DashboardData | null;
}

export default function ImpactHeroV2({
  dateRangeText = "1 Apr – 30 Jun 2026",
  dashboardData,
}: ImpactHeroV2Props) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mb-6 items-stretch">
      {/* 8 Cols: Hero Banner Card (Cream #F4EACF; Dark: #2B2720) */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
        className="
          lg:col-span-8
          bg-[#F4EACF] dark:bg-[#2B2720]
          border border-[#E8DFC5] dark:border-[#F4EACF]/14
          p-5 lg:p-6 rounded-[24px] shadow-sm
          flex flex-col justify-between min-h-[200px] sm:min-h-[210px] lg:min-h-[220px]
          relative overflow-hidden
        "
      >
        {/* Faint Decorative Background SVG Line Art */}
        <div className="absolute right-0 bottom-0 opacity-[0.05] pointer-events-none transform translate-x-1/6 translate-y-1/6 select-none">
          <svg width="340" height="340" viewBox="0 0 200 200" fill="none" xmlns="http://www.w3.org/2000/svg">
            <circle cx="100" cy="100" r="90" stroke="#7D3F1E" strokeWidth="2" strokeDasharray="4 4" />
            <path d="M100 10 L100 190 M10 100 L190 100" stroke="#7D3F1E" strokeWidth="1.5" />
          </svg>
        </div>

        {/* Top Header Row */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 relative z-10">
          <span className="text-lg lg:text-xl font-normal text-[#1F1B16] dark:text-[#F1E6C8]">
            My Impact
          </span>

          <div className="flex items-center gap-3 flex-wrap">


            {/* Export Report Pill */}
            {dashboardData ? (
              <ExportButton data={dashboardData} variant="topbar" />
            ) : (
              <button
                disabled
                className="bg-[#7D3F1E] text-white px-5 py-2 rounded-full text-xs font-medium uppercase tracking-wider flex items-center gap-2 shadow-md cursor-not-allowed opacity-60"
              >
                Export Report
              </button>
            )}
          </div>
        </div>

        {/* Central Headline Stack */}
        <div className="my-2 py-1 relative z-10">
          <h1 className="font-light font-display uppercase tracking-[0.12em] leading-[1.12] text-[#1F1B16] dark:text-[#F1E6C8] text-[24px] sm:text-[30px] lg:text-[38px] xl:text-[42px] text-balance break-words">
            SUSTAINABILITY IMPACT
          </h1>
          <p className="text-xs sm:text-sm lg:text-[14.5px] text-[#5B564E] dark:text-[#C2BCB0] font-normal max-w-2xl mt-1.5 leading-snug">
            What your procurement has changed so far: emissions avoided, livelihoods supported and how each ESG pillar scores.
          </p>
        </div>

        {/* 6–8px Brand Brown Bottom Accent Strip */}
        <div className="absolute inset-x-0 bottom-0 h-2 bg-[#7D3F1E] dark:bg-[#8A4622] rounded-b-[24px]" />
      </motion.div>

      {/* 4 Cols: Impact Visual Image Card */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
        className="
          lg:col-span-4
          rounded-[24px] overflow-hidden relative h-full min-h-[200px] sm:min-h-[210px] lg:min-h-[220px]
          border border-black/[0.07] dark:border-white/[0.12] shadow-sm
          bg-[#1F1B16] group flex flex-col justify-end p-2
        "
      >
        <Image
          src="/assets/Impact1.svg"
          alt="Woven craft baskets visual with impact note"
          fill
          className="object-contain rounded-[24px] object-center p-1 transition-transform duration-700 group-hover:scale-[1.02] dark:brightness-95"
          priority
        />

        {/* Subtle Bottom Gradient Scrim */}
        <div className="absolute inset-x-0 bottom-0 h-1/4 bg-gradient-to-t from-[#1F1B16]/80 to-transparent pointer-events-none rounded-[24px]" />
      </motion.div>
    </div>
  );
}
