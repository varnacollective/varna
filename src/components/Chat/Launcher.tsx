"use client";

import type { Ref } from "react";
import AssistantMark from "./AssistantMark";

interface Props {
  ref: Ref<HTMLButtonElement>;
  open: boolean;
  busy: boolean;
  onOpen: () => void;
}

/**
 * The round button that opens the assistant. A soft glowing orb in the
 * theme's accent; a slow ring turns while the assistant is working. Only
 * transform and opacity animate (GPU, no layout), and all motion stops for
 * people who ask for reduced motion.
 */
export default function Launcher({ ref, open, busy, onOpen }: Props) {
  return (
    <button
      ref={ref}
      type="button"
      onClick={onOpen}
      aria-label={busy ? "Open the assistant (working)" : "Open the assistant"}
      aria-hidden={open}
      tabIndex={open ? -1 : 0}
      className={`group fixed bottom-5 right-5 z-[55] grid h-14 w-14 cursor-pointer place-items-center rounded-full text-white outline-none transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform focus-visible:ring-4 focus-visible:ring-[var(--sa-accent-tint)] motion-reduce:transition-none ${
        open ? "pointer-events-none scale-50 opacity-0" : "scale-100 opacity-100 hover:-translate-y-0.5 hover:scale-105 active:scale-95"
      }`}
      style={{
        background:
          "radial-gradient(120% 120% at 30% 20%, color-mix(in oklab, var(--sa-accent) 55%, white) 0%, var(--sa-accent) 55%, var(--sa-accent-pressed) 100%)",
        boxShadow: "0 10px 30px -8px color-mix(in oklab, var(--sa-accent) 70%, transparent), inset 0 1px 0 rgb(255 255 255 / 0.25)",
      }}
    >
      {/* A slow light ring while working. */}
      <span
        aria-hidden
        className={`absolute -inset-1 rounded-full transition-opacity duration-300 motion-reduce:hidden ${busy ? "animate-[spin_2.4s_linear_infinite] opacity-100" : "opacity-0"}`}
        style={{
          background: "conic-gradient(from 0deg, transparent 0deg, color-mix(in oklab, var(--sa-accent) 45%, white) 90deg, transparent 180deg)",
          mask: "radial-gradient(farthest-side, transparent calc(100% - 3px), #000 calc(100% - 2px))",
        }}
      />
      <AssistantMark animated={!open} busy={busy} className="h-10 w-10 drop-shadow-sm transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-110 motion-reduce:transition-none" />
      {/* Name on hover, for mouse users (screen readers get the label). */}
      <span
        aria-hidden
        className="pointer-events-none absolute right-full mr-3 hidden translate-x-1 whitespace-nowrap rounded-full bg-[var(--sa-ink)] px-3 py-1 text-[12px] font-medium text-white opacity-0 shadow-[var(--sa-shadow-md)] transition-[transform,opacity] duration-200 group-hover:translate-x-0 group-hover:opacity-100 group-focus-visible:translate-x-0 group-focus-visible:opacity-100 sm:block"
      >
        Varna Assistant
      </span>
    </button>
  );
}
