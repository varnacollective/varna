"use client";

import { useId, useState } from "react";
import { AlertTriangle, CheckCircle2, ChevronRight, FileText, Info } from "lucide-react";
import type { IndicatorId, IndicatorScore } from "@/lib/scoring/calculate";
import { CONDITIONS, EVIDENCE, NUMBER_BANDS, WOMEN_LED_BONUS, type Evidence, type Tier } from "@/lib/scoring/framework";
import type { ChecklistPart } from "@/lib/scoring/from-answers";
import type { RegisterRow } from "@/lib/scoring/register";
import { PILLAR_NAMES, percent, scaleOf, weightOf } from "./explain";
import { INDICATOR_LABELS } from "./labels";

/**
 * The review's building blocks. Every card reads the same way, top to bottom:
 * what the supplier said, the documents, what we found, then what to do.
 * Each line carries a coloured tag so it's clear what kind of thing it is.
 */

// ---- tags ------------------------------------------------------------------------------

export type TagKind = "said" | "doc" | "checked" | "limited" | "problem" | "noProof" | "todo" | "result";

const TAGS: Readonly<Record<TagKind, { text: string; style: string }>> = {
  said: { text: "THEY SAID", style: "bg-[#e8eef9] text-[#2f4f8a]" },
  doc: { text: "DOCUMENT", style: "bg-[#efe8f7] text-[#5b3f86]" },
  checked: { text: "CHECKED", style: "bg-[#e6f3ea] text-[#2c6b40]" },
  limited: { text: "LIMITED", style: "bg-[var(--sa-warning-tint)] text-[var(--sa-warning-fg)]" },
  problem: { text: "PROBLEM", style: "bg-[#fbe9e7] text-[#a33a26]" },
  noProof: { text: "NO PROOF", style: "bg-[#fbe9e7] text-[#a33a26]" },
  todo: { text: "TO CHECK", style: "bg-[var(--sa-warning-tint)] text-[var(--sa-warning-fg)]" },
  result: { text: "RESULT", style: "bg-[var(--sa-sand)] text-[var(--sa-muted)]" },
};

export function Tag({ kind }: { kind: TagKind }) {
  const tag = TAGS[kind];
  return <span className={`inline-block whitespace-nowrap rounded px-1.5 py-0.5 text-[11px] font-bold tracking-wide ${tag.style}`}>{tag.text}</span>;
}

/** The legend shown at the top of each section. */
export function TagLegend() {
  return (
    <p className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-[var(--sa-muted)]">
      <span><Tag kind="said" /> their answer in the questionnaire</span>
      <span><Tag kind="doc" /> a file they uploaded</span>
      <span><Tag kind="checked" /> <Tag kind="limited" /> <Tag kind="problem" /> what we found</span>
    </p>
  );
}

/** One tagged line in a card. */
export function Line({ kind, children }: { kind: TagKind; children: React.ReactNode }) {
  return (
    <li className="grid gap-x-3 gap-y-1 border-t border-[#f3eee6] px-4 py-2.5 text-[14px] sm:grid-cols-[96px_minmax(0,1fr)]">
      <span><Tag kind={kind} /></span>
      <div className="min-w-0 break-words">{children}</div>
    </li>
  );
}

// ---- documents -------------------------------------------------------------------------

const GRADE_WORDS: Readonly<Record<string, string>> = {
  A: "Strong proof: from a government or accredited body, in date, in their name.",
  B: "Limited proof: you decide how much it counts.",
  C: "Their own document: it can count ¾ at most.",
  D: "It doesn't count.",
};

/** Scoring words in plain language. */
export function plain(text: string): string {
  return text
    .replace(/Decide: Third-Party Verified, Self-Reported or None\/Proxy\./g, "Decide how much it counts (Change).")
    .replace(/Third-Party Verified/g, "proved by a third party")
    .replace(/Self-Reported/g, "self-reported")
    .replace(/None\/Proxy/g, "no proof");
}

/** A document as tagged lines: the file, then each problem, or how strong it is. */
export function documentLines(row: RegisterRow): React.ReactNode[] {
  const key = `${row.fileId || row.type}-${row.fileName}`;
  if (!row.fileId) {
    return [
      <Line key={`${key}-claim`} kind="problem">
        They said they have <strong>{row.label}</strong>, but didn&apos;t upload it. It counts for nothing until we see it.
      </Line>,
    ];
  }
  // Portal checks have their own TO CHECK line.
  const issues = row.issues.filter((i) => !/not yet checked on the/i.test(i));
  return [
    <Line key={`${key}-file`} kind="doc">
      <a className="inline-flex items-center gap-1 font-medium underline" href={`/api/superadmin/scoring/files/${row.fileId}`} target="_blank" rel="noopener noreferrer">
        <FileText className="h-4 w-4 shrink-0" aria-hidden /> {row.fileName} <span className="sr-only">(opens in a new tab)</span>
      </a>
      <span className="text-[var(--sa-muted)]"> · {row.label}{row.holder ? `, issued to ${row.holder}` : ""}{row.validUntil ? `, valid until ${row.validUntil}` : ""}</span>
    </Line>,
    ...issues.map((issue) => <Line key={`${key}-${issue}`} kind="problem">{plain(issue)}</Line>),
    <Line key={`${key}-grade`} kind={row.grade === "A" ? "checked" : row.grade === "D" ? "problem" : "limited"}>
      Grade {row.grade}. {GRADE_WORDS[row.grade]}
    </Line>,
  ];
}

// ---- how it's worked out ---------------------------------------------------------------

const PROOF_WORDS: Readonly<Record<Evidence, string>> = {
  "Third-Party Verified": "full marks (proved by a third party)",
  "Self-Reported": "¾ (self-reported)",
  "None/Proxy": "half (no proof)",
};

const isCondition = (id: IndicatorId): id is keyof typeof CONDITIONS => id in CONDITIONS;

export interface Business {
  tier: Tier | null;
  craftLed: boolean;
  womenLed: boolean;
}

/** The ⓘ next to the points: the scale, the sum and the weight, on hover, focus or tap. */
function HowTip({ id, input, score, business, checklist }: { id: IndicatorId; input: number | string | null; score: IndicatorScore; business: Business; checklist: readonly ChecklistPart[] | undefined }) {
  const tipId = useId();
  const [open, setOpen] = useState(false);
  const scale = scaleOf(id, input ?? (isCondition(id) ? null : 0));
  const weight = weightOf(id, business.tier, business.craftLed);
  const bonus = id === "S2" && business.womenLed;
  const base = bonus ? NUMBER_BANDS.S2(typeof input === "number" ? input : 0) : score.raw;
  return (
    <span className="group relative inline-flex">
      <button
        type="button"
        className="inline-flex h-6 w-6 items-center justify-center rounded-full text-[var(--sa-accent)] hover:bg-[var(--sa-sand)]"
        aria-label="How it's worked out"
        aria-describedby={tipId}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        onBlur={() => setOpen(false)}
      >
        <Info className="h-4 w-4" aria-hidden />
      </button>
      <span
        id={tipId}
        role="tooltip"
        className={`absolute right-0 top-7 z-30 w-[min(320px,80vw)] rounded-lg bg-[#2a2420] p-3 text-left text-[12px] font-normal leading-relaxed text-white shadow-lg ${open ? "block" : "hidden group-hover:block group-focus-within:block"}`}
      >
        <strong className="block">How {score.effective.toFixed(1)} is worked out</strong>
        {checklist ? (
          <span className="block">Checklist total: {checklist.map((p) => `${p.label} ${String(p.points)}/${String(p.max)}`).join(" · ")} = {String(score.raw)} points</span>
        ) : (
          <>
            <span className="block">
              {input === null ? (isCondition(id) ? "Blank: " : "Blank, counted as 0: ") : ""}
              <strong className="text-[#ffd9a0]">{String(base)} points</strong>
              {bonus && ` + ${String(WOMEN_LED_BONUS)} women-led = ${String(score.raw)}`}
            </span>
            {scale && (
              <span className="block text-white/80">
                {scale.steps.map((s, i) => (
                  <span key={s.label} className={i === scale.current ? "font-semibold text-[#ffd9a0]" : ""}>
                    {i > 0 && " · "}
                    {s.label}: {s.points}
                  </span>
                ))}
              </span>
            )}
          </>
        )}
        <span className="block">
          × {PROOF_WORDS[score.evidence]} = <strong>{score.effective.toFixed(1)}</strong>
        </span>
        {weight && <span className="block text-white/80">{percent(weight.inPillar)} of {PILLAR_NAMES[weight.pillar]}: worth up to {weight.maxOfFinal} of the final 100.</span>}
      </span>
    </span>
  );
}

// ---- cards -----------------------------------------------------------------------------

/** The arrow in a <details> summary: the same one the cards use. The <details> needs `group`, the <summary> `SUMMARY_CLASS`. */
export const SUMMARY_CLASS = "flex cursor-pointer list-none items-center gap-2 [&::-webkit-details-marker]:hidden";
export function Arrow() {
  return <ChevronRight className="h-4 w-4 shrink-0 text-[var(--sa-muted)] transition-transform group-open:rotate-90" aria-hidden />;
}

/** The card's title; pressing it (or its arrow) shows or hides the details. */
function TitleToggle({ title, ask, changed, open, onToggle, controls, titleId }: { title: string; ask: string; changed: boolean; open: boolean; onToggle: () => void; controls: string; titleId?: string }) {
  return (
    <button type="button" className="flex min-w-0 items-start gap-2 text-left" aria-expanded={open} aria-controls={controls} onClick={onToggle}>
      <ChevronRight className={`mt-1 h-4 w-4 shrink-0 text-[var(--sa-muted)] transition-transform ${open ? "rotate-90" : ""}`} aria-hidden />
      <span className="min-w-0">
        <span id={titleId} className="block text-[16px] font-semibold">
          {title} {changed && <span className="sa-pill sa-pill-pending ml-1 align-middle">Changed by you</span>}
        </span>
        <span className="block text-[13px] text-[var(--sa-muted)]">{ask}</span>
        <span className="sr-only">{open ? "Hide details" : "Show details"}</span>
      </span>
    </button>
  );
}

/** Keeping a warned card as it is: the warning stays visible but no longer counts as to do. */
export interface Keep {
  kept: boolean;
  onKeep: (kept: boolean) => void;
}

function Footer({ attention, children, editLabel, open, onToggle, editable, keep }: { attention: string | null; children?: React.ReactNode; editLabel: string; open: boolean; onToggle: () => void; editable: boolean; keep?: Keep | undefined }) {
  const kept = attention !== null && keep?.kept === true;
  return (
    <div className="flex flex-col gap-3 rounded-b-xl bg-[var(--sa-sand)] px-4 py-2.5 text-[13px]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-start gap-1.5">
          {kept ? (
            <>
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--sa-success-fg)]" aria-hidden /> <span><strong>You kept it as it is.</strong> <span className="text-[var(--sa-muted)]">(It said: {attention})</span></span>
            </>
          ) : attention ? (
            <>
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--sa-warning-fg)]" aria-hidden /> <span><strong>Look at this:</strong> {attention}</span>
            </>
          ) : (
            <>
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--sa-success-fg)]" aria-hidden /> Looks right? Nothing to do.
            </>
          )}
        </p>
        {editable && (
          <span className="flex shrink-0 items-center gap-3">
            {attention && keep && (
              kept ? (
                <button type="button" className="text-[13px] underline" onClick={() => keep.onKeep(false)}>Undo</button>
              ) : (
                <button type="button" className="rounded-md border border-[var(--sa-accent)] bg-white px-2.5 py-1 text-[13px] font-medium text-[var(--sa-accent)]" onClick={() => keep.onKeep(true)}>
                  Keep as it is
                </button>
              )
            )}
            <button type="button" className="text-[13px] text-[var(--sa-accent)] underline" aria-expanded={open} onClick={onToggle}>
              {open ? "Close" : editLabel}
            </button>
          </span>
        )}
      </div>
      {open && children}
    </div>
  );
}

interface ScoreCardProps {
  id: IndicatorId;
  value: { input: number | string | null; evidence: Evidence | null };
  score: IndicatorScore | null | undefined;
  notApplicable: string | null;
  changed: boolean;
  reason: string;
  /** THEY SAID, DOCUMENT and CHECKED/PROBLEM lines, in that order. */
  lines: React.ReactNode[];
  checklist?: readonly ChecklistPart[] | undefined;
  attention: string | null;
  keep?: Keep | undefined;
  business: Business;
  editable: boolean;
  onChange: (part: { input?: number | string | null; evidence?: Evidence | null }) => void;
  onReset: () => void;
}

/** One score: the question it answers, what we based it on, and the points. */
export function ScoreCard({ id, value, score, notApplicable, changed, reason, lines, checklist, attention, keep, business, editable, onChange, onReset }: ScoreCardProps) {
  const label = INDICATOR_LABELS[id];
  const [editing, setEditing] = useState(false);
  const [open, setOpen] = useState(false);
  const inputId = `input-${id}`;
  const proofId = `proof-${id}`;
  const proofLine =
    score && value.input !== null
      ? score.evidence === "None/Proxy"
        ? <Line key="proof" kind="noProof">Nothing proves this, so it counts <strong>half</strong>.</Line>
        : score.evidence === "Self-Reported"
          ? <Line key="proof" kind="limited">Only their own document backs it, so it counts <strong>¾</strong>.</Line>
          : <Line key="proof" kind="checked">Proved by a third party: <strong>full marks</strong>.</Line>
      : null;

  return (
    <article id={`indicator-${id}`} aria-labelledby={`title-${id}`} className={`sa-card scroll-mt-20 overflow-visible rounded-xl p-0 ${notApplicable ? "opacity-60" : ""}`}>
      <header className="flex items-start justify-between gap-3 px-4 py-3">
        <h3 className="min-w-0">
          <TitleToggle title={label.name} ask={label.ask} changed={changed} open={open} onToggle={() => setOpen(!open)} controls={`details-${id}`} titleId={`title-${id}`} />
        </h3>
        <div className="flex shrink-0 items-center gap-1">
          {notApplicable ? (
            <span className="text-[13px] text-[var(--sa-muted)]">Not scored</span>
          ) : score ? (
            <>
              <p aria-label={`${score.effective.toFixed(1)} out of 100`}>
                <strong className="text-[24px]">{score.effective.toFixed(1)}</strong> <span className="text-[12px] text-[var(--sa-muted)]">/ 100</span>
              </p>
              <HowTip id={id} input={value.input} score={score} business={business} checklist={checklist} />
            </>
          ) : (
            <span className="text-[13px] text-[var(--sa-muted)]">No score</span>
          )}
        </div>
      </header>
      <ul id={`details-${id}`} hidden={!open}>
        {notApplicable ? <Line kind="result">{notApplicable}</Line> : null}
        {lines}
        {!notApplicable && proofLine}
        {!notApplicable && checklist && (
          <Line kind="result">
            <ul className="flex flex-col gap-0.5">
              {checklist.map((part) => (
                <li key={part.label} className="flex justify-between gap-3">
                  <span>{part.label} <span className="text-[12px] text-[var(--sa-muted)]">· {part.note}</span></span>
                  <strong className="shrink-0">{part.points}/{part.max}</strong>
                </li>
              ))}
            </ul>
          </Line>
        )}
        {!notApplicable && !checklist && <Line kind="result"><Clamp text={plain(reason)} /></Line>}
      </ul>
      {!notApplicable && (
        <Footer attention={attention} editLabel="Change" open={editing} onToggle={() => setEditing(!editing)} editable={editable} keep={keep}>
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="flex flex-col gap-1">
              <label htmlFor={inputId} className="text-[12px] font-medium">{label.input}</label>
              {isCondition(id) ? (
                <select id={inputId} className="sa-input w-full" value={typeof value.input === "string" ? value.input : ""} onChange={(e) => onChange({ input: e.target.value === "" ? null : e.target.value, evidence: e.target.value === "" ? null : (value.evidence ?? "None/Proxy") })}>
                  <option value="">Blank</option>
                  {Object.keys(CONDITIONS[id]).map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              ) : (
                <input
                  id={inputId}
                  type="number"
                  step="any"
                  inputMode="decimal"
                  className="sa-input w-full"
                  value={typeof value.input === "number" ? String(value.input) : ""}
                  placeholder="Blank"
                  onChange={(e) => {
                    const n = e.target.value.trim() === "" ? null : Number(e.target.value);
                    const input = n === null || Number.isFinite(n) ? n : null;
                    onChange({ input, evidence: input === null ? null : (value.evidence ?? "None/Proxy") });
                  }}
                />
              )}
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor={proofId} className="text-[12px] font-medium">How well is it proved?</label>
              <select id={proofId} className="sa-input w-full" value={value.evidence ?? ""} disabled={value.input === null} onChange={(e) => onChange({ evidence: e.target.value === "" ? null : (e.target.value as Evidence) })}>
                <option value="">Not proved (half)</option>
                {EVIDENCE.map((ev) => <option key={ev} value={ev}>{ev === "Third-Party Verified" ? "Proved by a third party (full)" : ev === "Self-Reported" ? "Their own document (¾)" : "Not proved (half)"}</option>)}
              </select>
            </div>
          </div>
          {changed && (
            <button type="button" className="w-fit text-[12px] underline" onClick={onReset}>
              Back to what we proposed
            </button>
          )}
        </Footer>
      )}
    </article>
  );
}

/** A fact about the business (tier, craft-led…): same layout as a score, with a value instead of points. */
export function FactCard({ title, ask, value, lines, attention, keep, changed, editable, editor }: { title: string; ask: string; value: string; lines: React.ReactNode[]; attention: string | null; keep?: Keep | undefined; changed: boolean; editable: boolean; editor: React.ReactNode }) {
  const [editing, setEditing] = useState(false);
  const [open, setOpen] = useState(false);
  const detailsId = useId();
  return (
    <article className="sa-card overflow-visible rounded-xl p-0">
      <header className="flex items-start justify-between gap-3 px-4 py-3">
        <h3 className="min-w-0">
          <TitleToggle title={title} ask={ask} changed={changed} open={open} onToggle={() => setOpen(!open)} controls={detailsId} />
        </h3>
        <strong className="shrink-0 text-[18px]">{value}</strong>
      </header>
      <ul id={detailsId} hidden={!open}>{lines}</ul>
      <Footer attention={attention} editLabel="Change" open={editing} onToggle={() => setEditing(!editing)} editable={editable} keep={keep}>
        {editor}
      </Footer>
    </article>
  );
}

/** Long text cut to a few lines until opened. */
export function Clamp({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const long = text.length > 220;
  const shown = long && !open ? `${text.replace(/ \(file:[^)]*\)/g, "").slice(0, 200).trimEnd()}…` : text;
  return (
    <>
      {shown}{" "}
      {long && (
        <button type="button" className="text-[12px] text-[var(--sa-accent)] underline" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? "Show less" : "Show all"}
        </button>
      )}
    </>
  );
}
