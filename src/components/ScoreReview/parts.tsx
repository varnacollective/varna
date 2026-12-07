"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle2, ExternalLink, FileText, XCircle } from "lucide-react";
import type { ExaminedDocument } from "@/agents/documents/examine-document";
import { PRODUCT_FIELDS, productsOf } from "@/lib/assessment/products";
import type { IndicatorId, IndicatorScore } from "@/lib/scoring/calculate";
import { CONDITIONS, EVIDENCE, NUMBER_BANDS, WOMEN_LED_BONUS, type Evidence, type Tier } from "@/lib/scoring/framework";
import type { ChecklistPart, Proposal } from "@/lib/scoring/from-answers";
import type { IdCheck } from "@/lib/scoring/ids";
import type { RegisterRow } from "@/lib/scoring/register";
import { OUTCOME_LABELS, REGISTRY_OUTCOMES, type RegistryLookup, type RegistryOutcome, type RegistryResult } from "@/lib/scoring/registry";
import { PILLAR_NAMES, percent, scaleOf, weightOf } from "./explain";
import { INDICATOR_LABELS } from "./labels";
import { call, when } from "./request";

export const EVIDENCE_LABELS: Readonly<Record<Evidence, string>> = {
  "Third-Party Verified": "Verified by a third party (full marks)",
  "Self-Reported": "Self-reported (¾ marks)",
  "None/Proxy": "No proof (half marks)",
};

const GRADES: Readonly<Record<string, { pill: string; meaning: string }>> = {
  A: { pill: "sa-pill-active", meaning: "Strong: government or accredited, in date, in their name" },
  B: { pill: "sa-pill-sent", meaning: "Limited: you decide how much it counts" },
  C: { pill: "sa-pill-pending", meaning: "Their own document" },
  D: { pill: "sa-pill-declined", meaning: "Doesn't count" },
};

const danger = "text-[var(--sa-danger-fg,#b42318)]";

// ---- flags --------------------------------------------------------------------------

export function FlagList({ flags }: { flags: readonly string[] }) {
  if (flags.length === 0) return null;
  return (
    <ul className="flex flex-col gap-2" aria-label="Things to look at">
      {flags.map((f) => {
        const stop = f.startsWith("Hard stop");
        return (
          <li key={f} className={`flex gap-2 rounded-lg border p-3 text-[13px] ${stop ? "border-[var(--sa-danger-fg,#b42318)] bg-[var(--sa-danger-tint)]" : "border-[var(--sa-warning-fg)] bg-[var(--sa-warning-tint)]"}`}>
            <AlertTriangle className={`mt-0.5 h-4 w-4 shrink-0 ${stop ? danger : "text-[var(--sa-warning-fg)]"}`} aria-hidden />
            <span>{f.replace(/^Hard stop: /, "")}{stop && <strong className={`ml-1 ${danger}`}>(hard stop)</strong>}</span>
          </li>
        );
      })}
    </ul>
  );
}

// ---- answers ------------------------------------------------------------------------

function textOf(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return "";
}

/** One answer as the supplier gave it: text, a list, product rows or supplier rows. */
export function AnswerValue({ kind, value }: { kind: string; value: unknown }) {
  const none = <span className="text-[var(--sa-muted)]">Not answered</span>;
  if (kind === "products") {
    const products = productsOf(value);
    if (products.length === 0) return none;
    return (
      <div className="flex flex-col gap-2">
        {products.map((p, i) => (
          <div key={`${p.name}-${String(i)}`} className="rounded-lg border border-[var(--sa-border)] p-3">
            <p className="font-medium">
              {p.name || `Product ${String(i + 1)}`} {p.hero === "Yes" && <span className="sa-pill sa-pill-active ml-1">Main product</span>}
            </p>
            <dl className="mt-1 grid gap-x-4 gap-y-1 text-[13px] sm:grid-cols-2">
              {PRODUCT_FIELDS.filter((f) => f.key !== "name" && f.key !== "hero" && p[f.key].trim() !== "").map((f) => (
                <div key={f.key} className="min-w-0">
                  <dt className="inline text-[var(--sa-muted)]">{f.label}: </dt>
                  <dd className="inline break-words">{p[f.key]}</dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
      </div>
    );
  }
  if (kind === "suppliers") {
    const rows = Array.isArray(value) ? value.filter((r): r is Record<string, unknown> => typeof r === "object" && r !== null) : [];
    if (rows.length === 0) return none;
    return (
      <ol className="list-decimal pl-5 text-[14px]">
        {rows.map((r, i) => (
          <li key={String(i)}>
            {r.isSelfSourced === true ? "Sources it themselves" : [textOf(r.name) || "No name", textOf(r.location) || "no place"].join(", ")}
            {textOf(r.supplies) && <span className="text-[var(--sa-muted)]"> · {textOf(r.supplies)}</span>}
          </li>
        ))}
      </ol>
    );
  }
  if (Array.isArray(value)) {
    const items = value.map(textOf).filter((v) => v !== "");
    if (items.length === 0) return none;
    return <ul className="list-disc pl-5 text-[14px]">{items.map((v) => <li key={v}>{v}</li>)}</ul>;
  }
  const text = textOf(value);
  return text ? <p className="whitespace-pre-wrap break-words text-[14px]">{text}</p> : none;
}

// ---- documents ----------------------------------------------------------------------

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="inline text-[var(--sa-muted)]">{label}: </dt>
      <dd className="inline break-words">{children}</dd>
    </div>
  );
}

/** One document: what it is, its grade in plain words, what was read from it, and any problem. */
export function DocumentCard({ row, doc, anchor }: { row: RegisterRow; doc: ExaminedDocument | undefined; anchor: string }) {
  const grade = GRADES[row.grade];
  const supports = row.supports.map((id) => INDICATOR_LABELS[id].name).join(", ");
  return (
    <div id={anchor} tabIndex={-1} className="flex scroll-mt-24 flex-col gap-2 rounded-lg border border-[var(--sa-border)] p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-medium">{row.label}</p>
          {row.fileId ? (
            <a className="inline-flex items-center gap-1 break-all text-[13px] underline" href={`/api/superadmin/scoring/files/${row.fileId}`} target="_blank" rel="noopener noreferrer">
              <FileText className="h-3.5 w-3.5 shrink-0" aria-hidden /> {row.fileName} <span className="sr-only">(opens in a new tab)</span>
            </a>
          ) : (
            <p className={`text-[13px] ${danger}`}>Not uploaded</p>
          )}
        </div>
        <span className={`sa-pill ${grade?.pill ?? ""}`} title={grade?.meaning}>
          Grade {row.grade}: {grade?.meaning}
        </span>
      </div>
      {doc && (
        <dl className="grid gap-x-4 gap-y-1 text-[13px] sm:grid-cols-2">
          {doc.issuer && <Fact label="Issued by">{doc.issuer.value}</Fact>}
          {doc.holder && <Fact label="Issued to">{doc.holder.value}</Fact>}
          {doc.numbers.map((n) => <Fact key={`${n.kind}-${n.value}`} label={n.kind === "certificate" ? "Certificate no." : n.kind.toUpperCase()}>{n.value}</Fact>)}
          {doc.issued_on && <Fact label="Issued">{doc.issued_on.value}</Fact>}
          {doc.valid_until && <Fact label="Valid until">{doc.valid_until.value}</Fact>}
          {doc.accreditation && <Fact label="Accreditation">{doc.accreditation.value}</Fact>}
          {doc.scope && <Fact label="Scope">{doc.scope.value}</Fact>}
          {doc.standards.length > 0 && <Fact label="Standards">{doc.standards.map((s) => s.value).join(", ")}</Fact>}
          {doc.results.length > 0 && <Fact label="Results">{doc.results.map((r) => r.value).join("; ")}</Fact>}
        </dl>
      )}
      {row.issues.length > 0 ? (
        <ul className="flex flex-col gap-1 text-[13px]">
          {row.issues.map((issue) => (
            <li key={issue} className="flex gap-1.5">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--sa-warning-fg)]" aria-hidden /> {issue}
            </li>
          ))}
        </ul>
      ) : (
        row.status === "Seen and read" && <p className="flex items-center gap-1.5 text-[13px] text-[var(--sa-success-fg)]"><CheckCircle2 className="h-3.5 w-3.5" aria-hidden /> No problems found.</p>
      )}
      {supports && <p className="text-[12px] text-[var(--sa-muted)]">Can support: {supports}</p>}
    </div>
  );
}

// ---- registration numbers ----------------------------------------------------------------

const OUTCOME_PILL: Readonly<Record<RegistryOutcome, string>> = { matches: "sa-pill-active", doesnt_match: "sa-pill-declined", not_found: "sa-pill-declined", cancelled: "sa-pill-declined", couldnt_check: "sa-pill-pending" };

/** A number to check on the government's site, with the result buttons. */
export function RegistryCheck({ lookup, latest, runId, editable }: { lookup: RegistryLookup; latest: RegistryResult | undefined; runId: string; editable: boolean }) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const noteId = `note-${lookup.kind}-${lookup.number}`;

  async function record(outcome: RegistryOutcome) {
    setBusy(true);
    const result = await call("POST", `/api/superadmin/scoring/runs/${runId}/registry`, { kind: lookup.kind, number: lookup.number, outcome, note: note.trim() || null });
    setBusy(false);
    setError(result.ok ? null : result.error);
    if (result.ok) {
      setNote("");
      router.refresh();
    }
  }

  const small = "rounded-md border border-[var(--sa-border)] bg-white px-2 py-1 text-[12px] hover:border-[var(--sa-accent)] disabled:opacity-50";
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-[var(--sa-border)] bg-[var(--sa-sand)] p-2.5 text-[13px]">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">{lookup.portal.register}</span>
        {latest ? <span className={`sa-pill ${OUTCOME_PILL[latest.outcome]}`}>{OUTCOME_LABELS[latest.outcome]}</span> : <span className="sa-pill sa-pill-pending">Not checked yet</span>}
        <a className="ml-auto inline-flex items-center gap-1 text-[12px] underline" href={lookup.portal.url} target="_blank" rel="noopener noreferrer">
          Open portal <ExternalLink className="h-3.5 w-3.5" aria-hidden /> <span className="sr-only">(opens in a new tab)</span>
        </a>
      </div>
      <p className="text-[12px]">
        Should show <strong>{lookup.expectNames.join(" or ") || "the business's name"}</strong>.{" "}
        <span className="text-[var(--sa-muted)]">{lookup.portal.steps}</span>
      </p>
      {latest && (
        <p className="text-[12px] text-[var(--sa-muted)]">
          {latest.method === "automatic" ? `Checked by ${latest.checkedBy}` : "Checked by hand"}, {when(latest.checkedAt)}{latest.note && `: ${latest.note}`}
        </p>
      )}
      {editable && (
        <div className="flex flex-wrap items-center gap-1.5">
          <label htmlFor={noteId} className="sr-only">What the portal showed for {lookup.number}</label>
          <input id={noteId} className="sa-input h-8 min-w-[160px] flex-1 text-[12px]" placeholder="What it showed (optional)" value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} />
          <div role="group" aria-label={`Result for ${lookup.number}`} className="flex flex-wrap gap-1.5">
            {REGISTRY_OUTCOMES.map((o) => (
              <button key={o} type="button" className={o === "matches" ? `${small} border-[var(--sa-accent)] font-medium text-[var(--sa-accent)]` : small} disabled={busy} onClick={() => void record(o)}>
                {OUTCOME_LABELS[o]}
              </button>
            ))}
          </div>
        </div>
      )}
      {error && <p role="alert" className={`text-[12px] ${danger}`}>{error}</p>}
    </div>
  );
}

/** The free checks on a number: format, PAN, state, year. */
export function IdChecks({ checks }: { checks: readonly IdCheck[] }) {
  if (checks.length === 0) return null;
  return (
    <ul className="flex flex-col gap-1 text-[13px]">
      {checks.map((c, i) => (
        <li key={`${c.label}-${String(i)}`} className="flex gap-1.5">
          {c.result === "passed" ? (
            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--sa-success-fg)]" aria-label="Passed" />
          ) : c.result === "failed" ? (
            <XCircle className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${danger}`} aria-label="Failed" />
          ) : (
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--sa-warning-fg)]" aria-label="Look at this" />
          )}
          <span>{c.detail}</span>
        </li>
      ))}
    </ul>
  );
}

// ---- indicators ------------------------------------------------------------------------

const isCondition = (id: IndicatorId): id is keyof typeof CONDITIONS => id in CONDITIONS;

const PROOF_SHORT: Readonly<Record<Evidence, { text: string; pill: string }>> = {
  "Third-Party Verified": { text: "Verified · full marks", pill: "sa-pill-active" },
  "Self-Reported": { text: "Self-reported · ¾", pill: "sa-pill-sent" },
  "None/Proxy": { text: "No proof · ½", pill: "sa-pill-pending" },
};

interface IndicatorCardProps {
  id: IndicatorId;
  proposal: Proposal | undefined;
  value: { input: number | string | null; evidence: Evidence | null };
  score: IndicatorScore | null | undefined;
  notApplicable: boolean;
  changed: boolean;
  checklist?: readonly ChecklistPart[] | undefined;
  /** The business facts that change how it's scored. */
  business: { tier: Tier | null; craftLed: boolean; womenLed: boolean };
  /** Where the score comes from: links to the answers and documents. */
  from: readonly { key: string; label: string; go: (() => void) | null }[];
  editable: boolean;
  onChange: (part: { input?: number | string | null; evidence?: Evidence | null }) => void;
  onReset: () => void;
}

/** One score: the points and proof at a glance, the reason, and the workings and controls in Details. */
export function IndicatorCard({ id, proposal, value, score, notApplicable, changed, checklist, business, from, editable, onChange, onReset }: IndicatorCardProps) {
  const label = INDICATOR_LABELS[id];
  const inputId = `input-${id}`;
  const proofId = `proof-${id}`;
  const proof = score ? PROOF_SHORT[score.evidence] : null;
  return (
    <div id={`indicator-${id}`} tabIndex={-1} className={`sa-card flex scroll-mt-24 flex-col gap-2 p-3 ${notApplicable ? "opacity-60" : ""}`}>
      <div className="flex items-start justify-between gap-3">
        <h4 className="text-[14px] font-semibold leading-tight">
          {label.name} <span className="font-normal text-[var(--sa-muted)]">{id}</span>
        </h4>
        <p className="shrink-0 text-right leading-tight" aria-label={`${label.name}: ${notApplicable ? "not scored" : score ? `${score.effective.toFixed(1)} of 100` : "no score"}`}>
          {notApplicable ? <span className="text-[12px] text-[var(--sa-muted)]">Not scored</span> : score ? <><strong className="text-[18px]">{score.effective.toFixed(1)}</strong><span className="text-[12px] text-[var(--sa-muted)]"> /100</span></> : "—"}
        </p>
      </div>
      {!notApplicable && (proof || changed) && (
        <div className="flex flex-wrap gap-1.5">
          {proof && <span className={`sa-pill ${proof.pill}`}>{proof.text}</span>}
          {changed && <span className="sa-pill sa-pill-pending">Changed by you</span>}
        </div>
      )}
      <Reason text={proposal?.reason ?? "Nothing in the answers or documents for this."} />
      {from.length > 0 && (
        <p className="text-[12px] text-[var(--sa-muted)]">
          From{" "}
          {from.map((f, i) => (
            <span key={f.key}>
              {i > 0 && ", "}
              {f.go ? <button type="button" className="underline hover:text-[var(--sa-accent)]" onClick={f.go}>{f.label}</button> : f.label}
            </span>
          ))}
        </p>
      )}
      {checklist && (
        <ul className="flex flex-col text-[12px]" aria-label="Checklist">
          {checklist.map((part) => (
            <li key={part.label} className="flex justify-between gap-2 border-t border-[var(--sa-border)] py-1">
              <span>{part.label} <span className="text-[var(--sa-muted)]">· {part.note}</span></span>
              <strong className="shrink-0">{part.points}/{part.max}</strong>
            </li>
          ))}
        </ul>
      )}
      {!notApplicable && (
        <details className="text-[13px]" open={changed}>
          <summary className="cursor-pointer text-[12px] font-medium text-[var(--sa-accent)]">Details and change</summary>
          <div className="mt-2 flex flex-col gap-3">
            <Workings id={id} input={value.input} score={score} business={business} />
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="flex flex-col gap-1">
                <label htmlFor={inputId} className="text-[12px] font-medium">{label.input}</label>
                {isCondition(id) ? (
                  <select id={inputId} className="sa-input w-full" value={typeof value.input === "string" ? value.input : ""} disabled={!editable} onChange={(e) => onChange({ input: e.target.value === "" ? null : e.target.value, evidence: e.target.value === "" ? null : (value.evidence ?? "None/Proxy") })}>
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
                    disabled={!editable}
                    onChange={(e) => {
                      const n = e.target.value.trim() === "" ? null : Number(e.target.value);
                      const input = n === null || Number.isFinite(n) ? n : null;
                      onChange({ input, evidence: input === null ? null : (value.evidence ?? "None/Proxy") });
                    }}
                  />
                )}
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor={proofId} className="text-[12px] font-medium">Proof</label>
                <select id={proofId} className="sa-input w-full" value={value.evidence ?? ""} disabled={!editable || value.input === null} onChange={(e) => onChange({ evidence: e.target.value === "" ? null : (e.target.value as Evidence) })}>
                  <option value="">No proof (half marks)</option>
                  {EVIDENCE.map((ev) => <option key={ev} value={ev}>{EVIDENCE_LABELS[ev]}</option>)}
                </select>
              </div>
            </div>
            {changed && editable && (
              <button type="button" className="w-fit text-[12px] underline" onClick={onReset}>
                Back to what we proposed
              </button>
            )}
          </div>
        </details>
      )}
    </div>
  );
}

const PROOF_WORDS: Readonly<Record<Evidence, string>> = {
  "Third-Party Verified": "full (verified)",
  "Self-Reported": "¾ (self-reported)",
  "None/Proxy": "½ (no proof)",
};

/** How one score is worked out: the scale, the sum, and what it adds to the final score. */
function Workings({ id, input, score, business }: { id: IndicatorId; input: number | string | null; score: IndicatorScore | null | undefined; business: IndicatorCardProps["business"] }) {
  const scale = scaleOf(id, input ?? (isCondition(id) ? null : 0));
  const weight = weightOf(id, business.tier, business.craftLed);
  const bonus = id === "S2" && business.womenLed;
  const base = bonus && typeof input === "number" ? NUMBER_BANDS.S2(input) : bonus ? NUMBER_BANDS.S2(0) : score?.raw;
  return (
    <div className="flex flex-col gap-2 rounded-lg bg-[var(--sa-sand)] p-3 text-[12px]">
      {scale && (
        <ol className="flex flex-wrap gap-1" aria-label="Scale">
          {scale.steps.map((step, i) => {
            const here = i === scale.current;
            return (
              <li key={step.label} aria-current={here ? "true" : undefined} className={`rounded border px-1.5 py-0.5 ${here ? "border-[var(--sa-accent)] bg-white font-semibold" : "border-transparent text-[var(--sa-muted)]"}`}>
                {step.label} <span className="whitespace-nowrap">→ {step.points}</span>
              </li>
            );
          })}
        </ol>
      )}
      {score && (
        <p>
          {input === null && (isCondition(id) ? "Blank: " : "Blank, counted as 0: ")}
          {String(base)} points
          {bonus && ` + ${String(WOMEN_LED_BONUS)} women-led = ${String(score.raw)}`} × {PROOF_WORDS[score.evidence]} = <strong>{score.effective.toFixed(1)}</strong>
        </p>
      )}
      {weight && (
        <p className="text-[var(--sa-muted)]">
          {percent(weight.inPillar)} of {PILLAR_NAMES[weight.pillar]}: worth up to {weight.maxOfFinal} of the final 100{score && `, adds ${(Math.round(score.effective * weight.maxOfFinal) / 100).toFixed(1)} now`}.
          {weight.countsForReliability && " Verified proof also raises Data reliability (Risk)."}
        </p>
      )}
    </div>
  );
}

/** The reason, with long AI quotes cut down to a few lines until opened. */
function Reason({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const long = text.length > 220;
  const shown = long && !open ? `${text.replace(/ \(file:[^)]*\)/g, "").slice(0, 200).trimEnd()}…` : text;
  return (
    <p className="text-[13px]">
      {shown}{" "}
      {long && (
        <button type="button" className="text-[12px] text-[var(--sa-accent)] underline" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? "Show less" : "Show all"}
        </button>
      )}
    </p>
  );
}
