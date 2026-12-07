"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ExternalLink } from "lucide-react";
import { scoreOf, withEdits, type Assembled, type ScoringEdits } from "@/lib/scoring/assemble";
import type { IndicatorId, ScoreResult } from "@/lib/scoring/calculate";
import { CONDITIONS, EVIDENCE, TIERS, type Evidence, type Tier } from "@/lib/scoring/framework";
import type { IdCheck } from "@/lib/scoring/ids";
import { OUTCOME_LABELS, REGISTRY_OUTCOMES, type RegistryLookup, type RegistryOutcome, type RegistryResult } from "@/lib/scoring/registry";
import { INDICATOR_LABELS, PILLARS } from "./labels";
import { call, formatUsd, when } from "./request";

export interface ReviewProps {
  runId: string;
  status: "running" | "ready" | "failed" | "approved";
  enterprise: string;
  brand: string | null;
  createdAt: string;
  costUsd: number;
  error: string | null;
  approval: { by: string | null; at: string | null; note: string | null };
  assembled: Assembled;
  edits: ScoringEdits;
  registryResults: RegistryResult[];
  aiRuns: { type: string; fileName: string | null; ok: boolean; model: string | null; costUsd: number; error: string | null }[];
}

const isCondition = (id: IndicatorId): id is keyof typeof CONDITIONS => id in CONDITIONS;
const GRADE_PILL: Record<string, string> = { A: "sa-pill-active", B: "sa-pill-sent", C: "sa-pill-pending", D: "sa-pill-declined" };
const CHECK_PILL: Record<IdCheck["result"], string> = { passed: "sa-pill-active", check: "sa-pill-pending", failed: "sa-pill-declined" };
const OUTCOME_PILL: Record<RegistryOutcome, string> = { matches: "sa-pill-active", doesnt_match: "sa-pill-declined", not_found: "sa-pill-declined", cancelled: "sa-pill-declined", couldnt_check: "sa-pill-pending" };

function Section({ title, id, children, description }: { title: string; id: string; children: React.ReactNode; description?: string | undefined }) {
  return (
    <section aria-labelledby={id} className="sa-card flex flex-col gap-3 p-4 sm:p-5">
      <div>
        <h2 id={id} className="text-[16px] font-semibold">{title}</h2>
        {description && <p className="mt-1 text-[13px] text-[var(--sa-muted)]">{description}</p>}
      </div>
      {children}
    </section>
  );
}

function ScoreSummary({ score, problems }: { score: ScoreResult | null; problems: string[] }) {
  if (!score) {
    return (
      <div role="status" className="text-[14px]">
        <p className="font-medium">No score yet.</p>
        <ul className="mt-1 list-disc pl-5 text-[13px] text-[var(--sa-muted)]">{problems.map((p) => <li key={p}>{p}</li>)}</ul>
      </div>
    );
  }
  const stats = [
    { label: "Final score", value: score.final.toFixed(1) },
    { label: "Band", value: score.band },
    { label: "Impact (50%)", value: score.impact.toFixed(1) },
    { label: "Readiness (30%)", value: score.readiness.toFixed(1) },
    { label: "Risk (20%)", value: score.risk.score.toFixed(1) },
    { label: "Confidence (RK2)", value: `${score.confidence.toFixed(0)}%` },
  ];
  return (
    <div className="flex flex-col gap-2">
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {stats.map((s) => (
          <div key={s.label} className="rounded-lg border border-[var(--sa-border)] p-3">
            <dt className="text-[12px] text-[var(--sa-muted)]">{s.label}</dt>
            <dd className="text-[20px] font-semibold">{s.value}</dd>
          </div>
        ))}
      </dl>
      <p className="text-[13px] text-[var(--sa-muted)]">
        Tier {score.tier} · E {score.pillars.E.toFixed(1)} · S {score.pillars.S.toFixed(1)} · G {score.pillars.G.toFixed(1)}
        {score.pillars.C !== null && ` · C ${score.pillars.C.toFixed(1)}`} · RK1 {score.risk.RK1.toFixed(0)} · RK3 {score.risk.RK3.toFixed(0)}
        {score.intersection && " · Intersection Supplier"}
      </p>
    </div>
  );
}

function RegistryRow({ lookup, latest, runId, editable }: { lookup: RegistryLookup; latest: RegistryResult | undefined; runId: string; editable: boolean }) {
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

  return (
    <li className="flex flex-col gap-2 rounded-lg border border-[var(--sa-border)] p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-[14px] font-semibold">{lookup.number}</span>
        <span className="text-[13px] text-[var(--sa-muted)]">{lookup.portal.register} · found in {lookup.foundIn.join(", ")}</span>
        {latest ? (
          <span className={`sa-pill ${OUTCOME_PILL[latest.outcome]}`}>{OUTCOME_LABELS[latest.outcome]}</span>
        ) : (
          <span className="sa-pill sa-pill-pending">Not checked</span>
        )}
      </div>
      <p className="text-[13px]">
        Should show: <strong>{lookup.expectNames.join(" / ") || "the business's name"}</strong>. {lookup.portal.steps}
      </p>
      {latest && (
        <p className="text-[12px] text-[var(--sa-muted)]">
          {latest.method === "automatic" ? `Checked by ${latest.checkedBy}` : "Checked by hand"} on {when(latest.checkedAt)}
          {latest.note && `: ${latest.note}`}
        </p>
      )}
      {editable && (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <a className="sa-btn-secondary" href={lookup.portal.url} target="_blank" rel="noopener noreferrer">
              Open {lookup.portal.register} <ExternalLink className="h-4 w-4" aria-hidden /> <span className="sr-only">(opens in a new tab)</span>
            </a>
            <label htmlFor={noteId} className="sr-only">Note for {lookup.number}</label>
            <input id={noteId} className="sa-input min-w-[200px] flex-1" placeholder="Note (optional): what the site showed" value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} />
          </div>
          <div role="group" aria-label={`Result for ${lookup.number}`} className="flex flex-wrap gap-2">
            {REGISTRY_OUTCOMES.map((o) => (
              <button key={o} type="button" className={o === "matches" ? "sa-btn-primary" : "sa-btn-secondary"} disabled={busy} onClick={() => void record(o)}>
                {OUTCOME_LABELS[o]}
              </button>
            ))}
          </div>
        </div>
      )}
      {error && <p role="alert" className="text-[13px] text-[var(--sa-danger-fg,#b42318)]">{error}</p>}
    </li>
  );
}

function IndicatorControl({ id, value, onChange, disabled }: { id: IndicatorId; value: number | string | null; onChange: (v: number | string | null) => void; disabled: boolean }) {
  const label = `${id} ${INDICATOR_LABELS[id].name}: ${INDICATOR_LABELS[id].input}`;
  if (isCondition(id)) {
    return (
      <select aria-label={label} className="sa-input w-full" value={typeof value === "string" ? value : ""} disabled={disabled} onChange={(e) => onChange(e.target.value === "" ? null : e.target.value)}>
        <option value="">Missing</option>
        {Object.keys(CONDITIONS[id]).map((c) => (
          <option key={c} value={c}>{c}</option>
        ))}
      </select>
    );
  }
  return (
    <input
      aria-label={label}
      type="number"
      step="any"
      inputMode="decimal"
      className="sa-input w-full"
      value={typeof value === "number" ? String(value) : ""}
      placeholder="Missing"
      disabled={disabled}
      onChange={(e) => {
        const n = e.target.value.trim() === "" ? null : Number(e.target.value);
        onChange(n === null || Number.isFinite(n) ? n : null);
      }}
    />
  );
}

export default function ReviewView(props: ReviewProps) {
  const { assembled, runId } = props;
  const router = useRouter();
  const editable = props.status === "ready";
  const [edits, setEdits] = useState<ScoringEdits>(props.edits);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [note, setNote] = useState("");

  const inputs = useMemo(() => withEdits(assembled.proposed, edits), [assembled.proposed, edits]);
  const live = useMemo(() => scoreOf(inputs), [inputs]);
  const change = (next: ScoringEdits) => {
    setEdits(next);
    setDirty(true);
    setMessage(null);
  };
  const setIndicator = (id: IndicatorId, part: { input?: number | string | null; evidence?: Evidence | null }) => {
    const current = inputs.indicators[id];
    change({ ...edits, indicators: { ...edits.indicators, [id]: { ...current, ...part } } });
  };
  const resetIndicator = (id: IndicatorId) => {
    const rest = Object.fromEntries(Object.entries(edits.indicators ?? {}).filter(([key]) => key !== id));
    change({ ...edits, indicators: rest });
  };

  const latest = new Map<string, RegistryResult>();
  for (const r of [...props.registryResults].sort((a, b) => a.checkedAt.localeCompare(b.checkedAt))) latest.set(`${r.kind}:${r.number}`, r);
  const unchecked = assembled.lookups.filter((l) => !latest.has(`${l.kind}:${l.number}`)).length;

  async function save() {
    setBusy(true);
    const result = await call("PUT", `/api/superadmin/scoring/runs/${runId}/edits`, { edits });
    setBusy(false);
    setMessage(result.ok ? { ok: true, text: "Changes saved." } : { ok: false, text: result.error });
    if (result.ok) {
      setDirty(false);
      router.refresh();
    }
  }

  async function approve() {
    setBusy(true);
    const result = await call("POST", `/api/superadmin/scoring/runs/${runId}/approve`, { note });
    setBusy(false);
    setMessage(result.ok ? { ok: true, text: "Score approved." } : { ok: false, text: result.error });
    if (result.ok) router.refresh();
  }

  const checks = { failed: assembled.idChecks.filter((c) => c.result === "failed"), check: assembled.idChecks.filter((c) => c.result === "check"), passed: assembled.idChecks.filter((c) => c.result === "passed") };
  const proposals = assembled.proposals;

  return (
    <div className="flex flex-col gap-5">
      {props.error && (
        <p role="alert" className="sa-card p-4 text-[14px] text-[var(--sa-danger-fg,#b42318)]">
          {props.error}
        </p>
      )}

      <Section id="score" title="Score" description={editable ? "Updates as you change the inputs below. Save your changes, then approve." : undefined}>
        <ScoreSummary score={live.score} problems={live.problems} />
        {props.status === "approved" ? (
          <p className="text-[14px]">
            <span className="sa-pill sa-pill-active">Approved</span> by {props.approval.by ?? "—"} on {props.approval.at ? when(props.approval.at) : "—"}
            {props.approval.note && `: ${props.approval.note}`}
          </p>
        ) : editable ? (
          <div className="flex flex-col gap-2 border-t border-[var(--sa-border)] pt-3">
            <div className="flex flex-wrap gap-2">
              <button type="button" className="sa-btn-secondary" disabled={!dirty || busy} onClick={() => void save()}>
                Save changes
              </button>
            </div>
            <label htmlFor="approval-note" className="sa-label">
              Approval note{assembled.hardStops.length > 0 ? " (required: there are hard stops)" : " (optional)"}
            </label>
            <textarea id="approval-note" className="sa-input min-h-[64px] w-full" value={note} maxLength={2000} onChange={(e) => setNote(e.target.value)} />
            <div className="flex flex-wrap items-center gap-3">
              <button type="button" className="sa-btn-primary" disabled={busy || dirty || !live.score} onClick={() => void approve()}>
                Approve score
              </button>
              {dirty && <span className="text-[13px] text-[var(--sa-muted)]">Save your changes before approving.</span>}
              {!dirty && unchecked > 0 && <span className="text-[13px] text-[var(--sa-muted)]">{unchecked} registration number(s) still to check below.</span>}
            </div>
          </div>
        ) : null}
        {message && (
          <p role={message.ok ? "status" : "alert"} className={`text-[13px] ${message.ok ? "text-[var(--sa-success-fg)]" : "text-[var(--sa-danger-fg,#b42318)]"}`}>
            {message.text}
          </p>
        )}
      </Section>

      <Section id="flags" title={`To look at (${String(assembled.flags.length)})`} description="Hard stops first. Each is something the answers, documents or checks couldn't settle.">
        {assembled.flags.length === 0 ? (
          <p className="text-[14px] text-[var(--sa-muted)]">Nothing flagged.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {assembled.flags.map((f) => (
              <li key={f} className={`rounded-lg border p-2 text-[13px] ${f.includes("Hard stop") ? "border-[var(--sa-danger-fg,#b42318)] font-medium" : "border-[var(--sa-border)]"}`}>
                {f}
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section id="registry" title="Registration numbers" description="Check each number on the government's free search (it asks for a captcha), then record what it showed. Automatic checks replace this once a verification service is set up.">
        {assembled.lookups.length === 0 ? (
          <p className="text-[14px] text-[var(--sa-muted)]">No registration numbers found in the answers or documents.</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {assembled.lookups.map((l) => (
              <RegistryRow key={`${l.kind}:${l.number}`} lookup={l} latest={latest.get(`${l.kind}:${l.number}`)} runId={runId} editable={editable} />
            ))}
          </ul>
        )}
        <details className="text-[13px]" open={checks.failed.length + checks.check.length > 0}>
          <summary className="cursor-pointer font-medium">
            Automatic number checks: {checks.passed.length} passed, {checks.check.length} to look at, {checks.failed.length} failed
          </summary>
          <ul className="mt-2 flex flex-col gap-1">
            {[...checks.failed, ...checks.check, ...checks.passed].map((c, i) => (
              <li key={`${c.label}-${String(i)}`} className="flex flex-wrap items-start gap-2">
                <span className={`sa-pill ${CHECK_PILL[c.result]}`}>{c.result === "check" ? "Look" : c.result === "failed" ? "Failed" : "Passed"}</span>
                <span>
                  <strong>{c.label}:</strong> {c.detail}
                </span>
              </li>
            ))}
          </ul>
        </details>
      </Section>

      <Section id="documents" title={`Documents (${String(assembled.register.length)})`} description="Graded by code from what the AI read: A government or accredited, in date, in their name · B third party but limited · C their own · D not seen or unreadable.">
        <div className="overflow-x-auto">
          <table className="sa-table w-full min-w-[720px]">
            <caption className="sr-only">Document register</caption>
            <thead>
              <tr>
                <th scope="col">Document</th>
                <th scope="col">Grade</th>
                <th scope="col">Issued by / to</th>
                <th scope="col">Valid until</th>
                <th scope="col">Supports</th>
                <th scope="col">Issues</th>
              </tr>
            </thead>
            <tbody>
              {assembled.register.map((r, i) => (
                <tr key={`${r.fileId}-${String(i)}`}>
                  <td>
                    <div className="font-medium">{r.label}</div>
                    <div className="text-[12px] text-[var(--sa-muted)]">{r.fileName || r.status}</div>
                  </td>
                  <td><span className={`sa-pill ${GRADE_PILL[r.grade] ?? ""}`}>{r.grade}</span></td>
                  <td className="text-[13px]">{[r.issuer, r.holder].filter(Boolean).join(" → ") || "—"}</td>
                  <td className="text-[13px]">{r.validUntil ?? "—"}</td>
                  <td className="text-[13px]">{r.supports.join(", ") || "—"}</td>
                  <td className="text-[13px]">{r.issues.join(" ") || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section id="enterprise" title="Enterprise">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="flex flex-col gap-1">
            <label htmlFor="tier" className="sa-label">Tier</label>
            <select id="tier" className="sa-input" value={inputs.tier ?? ""} disabled={!editable} onChange={(e) => change({ ...edits, tier: e.target.value as Tier })}>
              {inputs.tier === null && <option value="">Choose</option>}
              {TIERS.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </div>
          {(
            [
              ["craftLed", "Craft-led"],
              ["materialInnovation", "Material innovation"],
              ["womenLed", "Women-led"],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className="flex items-center gap-2 text-[14px] sm:mt-6">
              <input type="checkbox" checked={inputs[key]} disabled={!editable} onChange={(e) => change({ ...edits, [key]: e.target.checked })} />
              {label}
            </label>
          ))}
        </div>
      </Section>

      {PILLARS.filter((p) => p.label !== "Craft" || inputs.craftLed).map((pillar) => (
        <Section key={pillar.label} id={`pillar-${pillar.label}`} title={pillar.label}>
          <ul className="flex flex-col gap-3">
            {pillar.ids.map((id) => {
              const proposal = proposals.indicators[id];
              const value = inputs.indicators[id];
              const result = live.score?.indicators[id];
              const changed = edits.indicators?.[id] !== undefined;
              const notApplicable = live.score !== null && result === null;
              return (
                <li key={id} className={`grid gap-2 rounded-lg border border-[var(--sa-border)] p-3 md:grid-cols-[minmax(0,14rem)_minmax(0,1fr)_minmax(0,11rem)_5rem] md:items-start ${notApplicable ? "opacity-60" : ""}`}>
                  <div>
                    <div className="font-medium">{id} {INDICATOR_LABELS[id].name}</div>
                    <div className="text-[12px] text-[var(--sa-muted)]">{INDICATOR_LABELS[id].input}</div>
                    {changed && <span className="sa-pill sa-pill-pending mt-1">Changed</span>}
                  </div>
                  <div className="flex flex-col gap-1">
                    <IndicatorControl id={id} value={value.input} disabled={!editable} onChange={(v) => setIndicator(id, { input: v, evidence: v === null ? null : (value.evidence ?? "None/Proxy") })} />
                    <p className="text-[12px] text-[var(--sa-muted)]">
                      {proposal ? proposal.reason : "No proposal."}
                      {proposal && proposal.sources.length > 0 && ` Sources: ${proposal.sources.join(", ")}.`}
                    </p>
                    {(id === "G1" || id === "G3") && (
                      <ul className="text-[12px]">
                        {proposals.checklists[id].map((part) => (
                          <li key={part.label}>{part.label}: {part.points}/{part.max} ({part.note})</li>
                        ))}
                      </ul>
                    )}
                    {changed && editable && (
                      <button type="button" className="w-fit text-[12px] underline" onClick={() => resetIndicator(id)}>
                        Back to the proposal
                      </button>
                    )}
                  </div>
                  <select aria-label={`${id} evidence`} className="sa-input w-full" value={value.evidence ?? ""} disabled={!editable || value.input === null} onChange={(e) => setIndicator(id, { evidence: e.target.value === "" ? null : (e.target.value as Evidence) })}>
                    <option value="">No evidence tag</option>
                    {EVIDENCE.map((ev) => <option key={ev} value={ev}>{ev}</option>)}
                  </select>
                  <div className="text-[13px] md:text-right">
                    {notApplicable ? "n/a" : result ? <><span className="font-semibold">{result.effective.toFixed(1)}</span><span className="text-[var(--sa-muted)]"> /{result.raw}</span></> : "—"}
                  </div>
                </li>
              );
            })}
          </ul>
        </Section>
      ))}

      <Section id="risk" title="Risk deductions" description="Proposed from the answers; each block's total is what the score uses (0–100).">
        <ul className="flex flex-col gap-1 text-[13px]">
          {proposals.deductions.length === 0 && <li className="text-[var(--sa-muted)]">None proposed.</li>}
          {proposals.deductions.map((d) => (
            <li key={`${d.block}-${d.label}`}>
              <strong>{d.block} −{d.points}</strong> {d.label}: {d.reason}
            </li>
          ))}
        </ul>
        <div className="grid gap-3 sm:grid-cols-2">
          {(["rk1Deduction", "rk3Deduction"] as const).map((key) => (
            <div key={key} className="flex flex-col gap-1">
              <label htmlFor={key} className="sa-label">{key === "rk1Deduction" ? "RK1 regulatory deduction" : "RK3 material deduction"}</label>
              <input
                id={key}
                type="number"
                min={0}
                max={100}
                className="sa-input"
                value={inputs[key]}
                disabled={!editable}
                onChange={(e) => {
                  const n = Number(e.target.value);
                  if (Number.isFinite(n) && n >= 0 && n <= 100) change({ ...edits, [key]: n });
                }}
              />
            </div>
          ))}
        </div>
      </Section>

      <Section id="ai" title="AI runs" description={`Scored ${when(props.createdAt)}. Cost ${formatUsd(props.costUsd)}.`}>
        <ul className="flex flex-col gap-1 text-[13px]">
          {props.aiRuns.length === 0 && <li className="text-[var(--sa-muted)]">No AI calls (earlier reads were reused).</li>}
          {props.aiRuns.map((r, i) => (
            <li key={`${r.type}-${String(i)}`}>
              {r.ok ? "✓" : "✗"} {r.type === "examine_document" ? `Read ${r.fileName ?? "a file"}` : "Judgements"} · {r.model ?? "no model"} · {formatUsd(r.costUsd)}
              {r.error && ` · ${r.error}`}
            </li>
          ))}
        </ul>
      </Section>
    </div>
  );
}

