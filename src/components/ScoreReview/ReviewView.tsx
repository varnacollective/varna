"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight } from "lucide-react";
import type { ExaminedDocument } from "@/agents/documents/examine-document";
import { SECTIONS, type Answers } from "@/lib/assessment/questions";
import { scoreOf, withEdits, type Assembled, type ScoringEdits } from "@/lib/scoring/assemble";
import type { IndicatorId, ScoreResult } from "@/lib/scoring/calculate";
import type { Evidence } from "@/lib/scoring/framework";
import type { ExaminedFile, RegisterRow } from "@/lib/scoring/register";
import type { RegistryLookup, RegistryResult } from "@/lib/scoring/registry";
import { ScoreWorkings } from "./breakdown";
import { EnterpriseBox } from "./enterprise";
import { INDICATOR_LABELS } from "./labels";
import { AnswerValue, DocumentCard, FlagList, IdChecks, IndicatorCard, RegistryCheck } from "./parts";
import { call, formatUsd, when } from "./request";
import { REVIEW_SECTIONS, SUMMARY_ID, sectionOfClaim, sectionOfFlag, sectionOfIndicator, sectionOfUpload, type ReviewSection } from "./sections";

export interface ReviewProps {
  runId: string;
  status: "running" | "ready" | "failed" | "approved";
  createdAt: string;
  costUsd: number;
  error: string | null;
  approval: { by: string | null; at: string | null; note: string | null };
  answers: Answers;
  assembled: Assembled;
  exams: ExaminedFile[];
  files: { id: string; fileName: string; questionRef: string | null }[];
  edits: ScoringEdits;
  registryResults: RegistryResult[];
  aiRuns: { type: string; fileName: string | null; ok: boolean; model: string | null; costUsd: number; error: string | null }[];
}

/**
 * What a score's source points to: a question ("q2_products[0].sustainable_pct"
 * and "product.material" → q2_products) or an uploaded file ("file:Report.pdf#2").
 */
function originOf(source: string): { question: string } | { file: string } | null {
  if (source.startsWith("file:")) return { file: source.slice(5).replace(/#\d+$/, "") };
  if (source.startsWith("product.")) return { question: "q2_products" };
  if (source === "documents") return null;
  return { question: source.replace(/\[.*$/, "").replace(/\..*$/, "") };
}

/** Every question in the form: its number, wording and section. */
const QUESTIONS = new Map(SECTIONS.flatMap((s) => s.questions.map((q) => [q.key, { ref: q.ref, label: q.label, section: `s${String(s.number)}` }] as const)));

/** Registration numbers shown under the question they answer. */
const NUMBER_QUESTION: Readonly<Record<string, string>> = { q1_9_gstin: "gstin", q1_8_udyam: "udyam" };

function ScoreBox({ score, problems }: { score: ScoreResult | null; problems: readonly string[] }) {
  if (!score) {
    return (
      <div role="status" className="text-[14px]">
        <p className="font-medium">No score yet.</p>
        <ul className="mt-1 list-disc pl-5 text-[13px] text-[var(--sa-muted)]">{problems.map((p) => <li key={p}>{p}</li>)}</ul>
      </div>
    );
  }
  const stats = [
    { label: "Sutra score", value: score.final.toFixed(1) },
    { label: "Band", value: score.band },
    { label: "Impact (50%)", value: score.impact.toFixed(1) },
    { label: "Readiness (30%)", value: score.readiness.toFixed(1) },
    { label: "Risk (20%)", value: score.risk.score.toFixed(1) },
    { label: "Verified data", value: `${score.confidence.toFixed(0)}%` },
  ];
  return (
    <div className="flex flex-col gap-2">
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {stats.map((s) => (
          <div key={s.label} className="rounded-lg border border-[var(--sa-border)] p-3">
            <dt className="text-[12px] text-[var(--sa-muted)]">{s.label}</dt>
            <dd className="text-[20px] font-semibold">{s.value}</dd>
          </div>
        ))}
      </dl>
      <p className="text-[13px] text-[var(--sa-muted)]">
        Tier {score.tier} · Environment {score.pillars.E.toFixed(1)} · Social {score.pillars.S.toFixed(1)} · Governance {score.pillars.G.toFixed(1)}
        {score.pillars.C !== null && ` · Craft ${score.pillars.C.toFixed(1)}`}
        {score.intersection && " · Intersection Supplier"}
      </p>
    </div>
  );
}

export default function ReviewView(props: ReviewProps) {
  const { assembled, runId, answers } = props;
  const router = useRouter();
  const editable = props.status === "ready";
  const [edits, setEdits] = useState<ScoringEdits>(props.edits);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [note, setNote] = useState("");

  const inputs = useMemo(() => withEdits(assembled.proposed, edits), [assembled.proposed, edits]);
  const live = useMemo(() => scoreOf(inputs), [inputs]);

  const sections = REVIEW_SECTIONS.filter((s) => s.id !== "s6" || inputs.craftLed);
  const [current, setCurrent] = useState<string>(sections[0]?.id ?? SUMMARY_ID);
  const index = Math.max(0, sections.findIndex((s) => s.id === current));
  const section: ReviewSection = sections[index] ?? (REVIEW_SECTIONS.at(-1) as ReviewSection);

  // Where everything goes.
  const flagsBySection = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const f of assembled.flags) {
      const at = sectionOfFlag(f);
      if (at) map.set(at, [...(map.get(at) ?? []), f]);
    }
    return map;
  }, [assembled.flags]);

  const documents = useMemo(() => {
    const refOf = new Map(props.files.map((f) => [f.id, f.questionRef]));
    const examined = new Map(props.exams.map((e) => [e.fileId, e.documents ?? []]));
    const seen = new Map<string, number>();
    return assembled.register.map((row: RegisterRow) => {
      const n = seen.get(row.fileId) ?? 0;
      seen.set(row.fileId, n + 1);
      const doc: ExaminedDocument | undefined = row.fileId ? examined.get(row.fileId)?.[n] : undefined;
      const at = row.fileId ? sectionOfUpload(refOf.get(row.fileId) ?? null) : sectionOfClaim(row.type);
      return { row, doc, at };
    });
  }, [assembled.register, props.exams, props.files]);

  const feeds = useMemo(() => {
    const map = new Map<string, IndicatorId[]>();
    for (const [id, p] of Object.entries(assembled.proposals.indicators) as [IndicatorId, { sources: string[] }][]) {
      const keys = p.sources.map(originOf).flatMap((o) => (o && "question" in o ? [o.question] : []));
      for (const key of new Set(keys)) map.set(key, [...(map.get(key) ?? []), id]);
    }
    return map;
  }, [assembled.proposals.indicators]);

  const latest = useMemo(() => {
    const map = new Map<string, RegistryResult>();
    for (const r of [...props.registryResults].sort((a, b) => a.checkedAt.localeCompare(b.checkedAt))) map.set(`${r.kind}:${r.number}`, r);
    return map;
  }, [props.registryResults]);
  const unchecked = assembled.lookups.filter((l) => !latest.has(`${l.kind}:${l.number}`)).length;

  const attention = (id: string) => (flagsBySection.get(id) ?? []).length + (id === "s1" ? unchecked : 0);
  const hasStop = (id: string) => (flagsBySection.get(id) ?? []).some((f) => f.startsWith("Hard stop"));

  // Edits.
  const change = (next: ScoringEdits) => {
    setEdits(next);
    setDirty(true);
    setMessage(null);
  };
  const setIndicator = (id: IndicatorId, part: { input?: number | string | null; evidence?: Evidence | null }) => {
    change({ ...edits, indicators: { ...edits.indicators, [id]: { ...inputs.indicators[id], ...part } } });
  };
  const resetIndicator = (id: IndicatorId) => {
    change({ ...edits, indicators: Object.fromEntries(Object.entries(edits.indicators ?? {}).filter(([key]) => key !== id)) });
  };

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

  const go = (id: string) => {
    setCurrent(id);
    setTarget(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // Jumping to one answer, document or score: open its section, then scroll to it.
  const [target, setTarget] = useState<string | null>(null);
  const jump = (sectionId: string, elementId: string) => {
    setCurrent(sectionId);
    setTarget(elementId);
  };
  useEffect(() => {
    if (!target) return;
    const element = document.getElementById(target);
    element?.scrollIntoView({ behavior: "smooth", block: "start" });
    element?.focus({ preventScroll: true });
  }, [target, current]);

  const visible = new Set(sections.map((s) => s.id));
  const fromOf = (id: IndicatorId) => {
    const sources = [...(assembled.proposals.indicators[id]?.sources ?? []), ...((id === "G1" || id === "G3") ? assembled.proposals.checklists[id].flatMap((p) => p.sources) : [])];
    const seen = new Set<string>();
    return sources.flatMap((source) => {
      const origin = originOf(source);
      if (!origin) return [];
      if ("question" in origin) {
        const q = QUESTIONS.get(origin.question);
        if (!q || seen.has(origin.question)) return [];
        seen.add(origin.question);
        return [{ key: origin.question, label: `${q.ref} ${q.label}`, go: visible.has(q.section) ? () => jump(q.section, `answer-${origin.question}`) : null }];
      }
      const doc = documents.findIndex((d) => d.row.fileName === origin.file);
      if (seen.has(source)) return [];
      seen.add(source);
      const at = documents[doc]?.at;
      return [{ key: source, label: origin.file, go: at && visible.has(at) ? () => jump(at, `document-${String(doc)}`) : null }];
    });
  };

  const indicatorCards = (ids: readonly IndicatorId[]) =>
    ids.map((id) => (
      <IndicatorCard
        key={id}
        id={id}
        proposal={assembled.proposals.indicators[id]}
        value={inputs.indicators[id]}
        score={live.score?.indicators[id]}
        notApplicable={live.score !== null && live.score.indicators[id] === null}
        changed={edits.indicators?.[id] !== undefined}
        checklist={id === "G1" || id === "G3" ? assembled.proposals.checklists[id] : undefined}
        from={fromOf(id)}
        business={{ tier: inputs.tier, craftLed: inputs.craftLed, womenLed: inputs.womenLed }}
        editable={editable}
        onChange={(part) => setIndicator(id, part)}
        onReset={() => resetIndicator(id)}
      />
    ));

  const lookupRows = (lookups: readonly RegistryLookup[]) =>
    lookups.map((l) => (
      <div key={`${l.kind}:${l.number}`} className="flex flex-col gap-2">
        <RegistryCheck lookup={l} latest={latest.get(`${l.kind}:${l.number}`)} runId={runId} editable={editable} />
        <IdChecks checks={assembled.idChecks.filter((c) => c.detail.includes(l.number) || (l.kind === "gstin" && c.detail.includes(l.number.slice(2, 12))))} />
      </div>
    ));

  const formSection = SECTIONS.find((s) => s.number === section.number);
  const sectionDocs = documents.map((d, i) => ({ ...d, anchor: `document-${String(i)}` })).filter((d) => d.at === section.id);
  const shownLookups = new Set(Object.values(NUMBER_QUESTION));
  const otherLookups = assembled.lookups.filter((l) => !shownLookups.has(l.kind));

  return (
    <div className="flex flex-col gap-4">
      {/* Steps across the top, staying in view while scrolling. */}
      <nav aria-label="Review sections" className="sticky top-0 z-20 -mx-1 flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-[var(--sa-border)] bg-[var(--sa-canvas)] px-1 py-2">
        <ol className="flex flex-1 gap-1.5 overflow-x-auto md:flex-wrap md:overflow-visible">
          {sections.map((s, i) => {
            const count = attention(s.id);
            const active = s.id === section.id;
            return (
              <li key={s.id} className="shrink-0">
                <button
                  type="button"
                  aria-current={active ? "step" : undefined}
                  onClick={() => go(s.id)}
                  className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-[13px] ${active ? "border-[var(--sa-accent)] bg-[var(--sa-accent)] font-semibold text-white" : "border-[var(--sa-border)] bg-white hover:border-[var(--sa-accent)]"}`}
                >
                  <span className="whitespace-nowrap">{s.number ? `${String(i + 1)}. ` : ""}{s.title}</span>
                  {count > 0 && (
                    <span className={`rounded-full px-1.5 text-[11px] font-semibold ${hasStop(s.id) ? "bg-[var(--sa-danger-tint)] text-[var(--sa-danger-fg,#b42318)]" : "bg-[var(--sa-warning-tint)] text-[var(--sa-warning-fg)]"}`} aria-label={`${String(count)} to look at`}>
                      {count}
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ol>
        <p className="shrink-0 text-[13px]" aria-live="polite">
          {live.score ? <>Score <strong className="text-[16px]">{live.score.final.toFixed(1)}</strong> <span className="text-[var(--sa-muted)]">{live.score.band}</span></> : <span className="text-[var(--sa-muted)]">No score yet</span>}
        </p>
      </nav>

      <div className="flex min-w-0 flex-col gap-5">
        {props.error && <p role="alert" className="sa-card p-4 text-[14px] text-[var(--sa-danger-fg,#b42318)]">{props.error}</p>}

        <header>
          <h2 className="text-[20px] font-semibold">{section.title}</h2>
          <p className="text-[13px] text-[var(--sa-muted)]">
            {section.id === SUMMARY_ID ? "The score, everything left to look at, and approval." : "Their answers and documents, with the scores they give alongside."}
          </p>
        </header>

        <FlagList flags={flagsBySection.get(section.id) ?? []} />

        <div className={section.id === SUMMARY_ID ? "flex flex-col gap-5" : "grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_380px]"}>
        <div className="flex min-w-0 flex-col gap-5">
        {section.id === "s1" && (
          <EnterpriseBox
            answers={answers}
            value={{ tier: inputs.tier, craftLed: inputs.craftLed, materialInnovation: inputs.materialInnovation, womenLed: inputs.womenLed }}
            proposed={{ tier: assembled.proposed.tier, craftLed: assembled.proposed.craftLed, materialInnovation: assembled.proposed.materialInnovation, womenLed: assembled.proposed.womenLed }}
            editable={editable}
            onChange={({ tier, ...rest }) => change({ ...edits, ...rest, ...(tier ? { tier } : {}) })}
          />
        )}

        {formSection && (
          <section aria-labelledby="answers" className="sa-card flex flex-col p-4">
            <h3 id="answers" className="mb-2 font-semibold">Their answers</h3>
            <dl className="flex flex-col divide-y divide-[var(--sa-border)]">
              {formSection.questions
                .filter((q) => q.kind !== "video" && q.kind !== "upload" && (q.showIf?.(answers) ?? true))
                .map((q) => {
                  const used = feeds.get(q.key) ?? [];
                  const numberKind = NUMBER_QUESTION[q.key];
                  return (
                    <div key={q.key} id={`answer-${q.key}`} tabIndex={-1} className="grid scroll-mt-24 gap-x-4 gap-y-1 py-2.5 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
                      <dt className="text-[13px] text-[var(--sa-muted)]"><span className="font-medium">{q.ref}</span> {q.label}</dt>
                      <dd className="flex min-w-0 flex-col gap-1.5">
                        <AnswerValue kind={q.kind} value={answers[q.key]} />
                        {used.length > 0 && (
                          <p className="text-[12px]">
                            <span className="text-[var(--sa-muted)]">Used for </span>
                            {used.map((id, i) => {
                              const at = sectionOfIndicator(id);
                              return (
                                <span key={id}>
                                  {i > 0 && ", "}
                                  {visible.has(at) ? (
                                    <button type="button" className="text-[var(--sa-accent)] underline" onClick={() => jump(at, `indicator-${id}`)}>{INDICATOR_LABELS[id].name}</button>
                                  ) : (
                                    INDICATOR_LABELS[id].name
                                  )}
                                </span>
                              );
                            })}
                          </p>
                        )}
                        {numberKind && lookupRows(assembled.lookups.filter((l) => l.kind === numberKind))}
                      </dd>
                    </div>
                  );
                })}
            </dl>
          </section>
        )}

        {section.id === "s1" && otherLookups.length > 0 && (
          <section aria-labelledby="other-numbers" className="sa-card flex flex-col gap-3 p-4">
            <h3 id="other-numbers" className="font-semibold">Other registration numbers on their documents</h3>
            {lookupRows(otherLookups)}
          </section>
        )}

        {(sectionDocs.length > 0 || section.id !== SUMMARY_ID) && (
          <section aria-labelledby="docs" className="sa-card flex flex-col gap-3 p-4">
            <h3 id="docs" className="font-semibold">Their documents{sectionDocs.length > 0 && ` (${String(sectionDocs.length)})`}</h3>
            {sectionDocs.length === 0 ? <p className="text-[14px] text-[var(--sa-muted)]">None for this part.</p> : sectionDocs.map((d) => <DocumentCard key={d.anchor} row={d.row} doc={d.doc} anchor={d.anchor} />)}
          </section>
        )}
        </div>

        {section.id !== SUMMARY_ID && section.indicators.length > 0 && (
          <aside aria-labelledby="scores" className="flex flex-col gap-2">
            <h3 id="scores" className="font-semibold">Scores from this part</h3>
            <p className="text-[12px] text-[var(--sa-muted)]">Click an answer&apos;s “Used for” to jump here; click “From” to jump back.</p>
            {indicatorCards(section.indicators)}
          </aside>
        )}
        </div>

        {section.id === SUMMARY_ID && (
          <section aria-labelledby="score" className="sa-card flex flex-col gap-3 p-4">
            <h3 id="score" className="font-semibold">Score</h3>
            <ScoreBox score={live.score} problems={live.problems} />
            {live.score && <ScoreWorkings score={live.score} />}
          </section>
        )}

        {section.id === SUMMARY_ID && (
          <section aria-labelledby="certifications" className="flex flex-col gap-3">
            <h3 id="certifications" className="font-semibold">Certifications</h3>
            {indicatorCards(section.indicators)}
          </section>
        )}

        {section.id === SUMMARY_ID && (
          <>
            <section aria-labelledby="risk" className="sa-card flex flex-col gap-3 p-4">
              <h3 id="risk" className="font-semibold">Risk deductions</h3>
              <ul className="flex flex-col gap-1 text-[13px]">
                {assembled.proposals.deductions.length === 0 && <li className="text-[var(--sa-muted)]">None proposed.</li>}
                {assembled.proposals.deductions.map((d) => (
                  <li key={`${d.block}-${d.label}`}>
                    <strong>−{d.points} {d.label}</strong> ({d.block === "RK1" ? "regulatory" : "material"}): {d.reason}
                  </li>
                ))}
              </ul>
              <div className="grid gap-3 sm:grid-cols-2">
                {(["rk1Deduction", "rk3Deduction"] as const).map((key) => (
                  <div key={key} className="flex flex-col gap-1">
                    <label htmlFor={key} className="sa-label">{key === "rk1Deduction" ? "Regulatory deduction in total (0–100)" : "Material deduction in total (0–100)"}</label>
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
            </section>

            <section aria-labelledby="approve" className="sa-card flex flex-col gap-3 p-4">
              <h3 id="approve" className="font-semibold">Approval</h3>
              {props.status === "approved" ? (
                <p className="text-[14px]">
                  <span className="sa-pill sa-pill-active">Approved</span> by {props.approval.by ?? "—"}, {props.approval.at ? when(props.approval.at) : "—"}
                  {props.approval.note && `: ${props.approval.note}`}
                </p>
              ) : editable ? (
                <>
                  {unchecked > 0 && (
                    <p className="text-[13px]">
                      {unchecked} registration number(s) still to check in{" "}
                      <button type="button" className="underline" onClick={() => go("s1")}>About the enterprise</button>.
                    </p>
                  )}
                  <label htmlFor="approval-note" className="sa-label">Note{assembled.hardStops.length > 0 ? " (needed: there are hard stops)" : " (optional)"}</label>
                  <textarea id="approval-note" className="sa-input min-h-[64px] w-full" value={note} maxLength={2000} onChange={(e) => setNote(e.target.value)} />
                  <button type="button" className="sa-btn-primary w-fit" disabled={busy || dirty || !live.score} onClick={() => void approve()}>
                    Approve this score
                  </button>
                  {dirty && <p className="text-[13px] text-[var(--sa-muted)]">Save your changes first.</p>}
                </>
              ) : (
                <p className="text-[14px] text-[var(--sa-muted)]">This run can&apos;t be approved ({props.status}).</p>
              )}
            </section>

            <details className="sa-card p-4 text-[13px]">
              <summary className="cursor-pointer font-semibold">AI used: {formatUsd(props.costUsd)}, scored {when(props.createdAt)}</summary>
              <ul className="mt-2 flex flex-col gap-1">
                {props.aiRuns.length === 0 && <li className="text-[var(--sa-muted)]">No AI calls (earlier reads reused).</li>}
                {props.aiRuns.map((r, i) => (
                  <li key={`${r.type}-${String(i)}`}>
                    {r.ok ? "✓" : "✗"} {r.type === "examine_document" ? `Read ${r.fileName ?? "a file"}` : "Judgements"} · {r.model ?? "no model"} · {formatUsd(r.costUsd)}
                    {r.error && ` · ${r.error}`}
                  </li>
                ))}
              </ul>
            </details>
          </>
        )}

        {message && (
          <p role={message.ok ? "status" : "alert"} className={`text-[13px] ${message.ok ? "text-[var(--sa-success-fg)]" : "text-[var(--sa-danger-fg,#b42318)]"}`}>
            {message.text}
          </p>
        )}

        <div className="flex flex-wrap justify-between gap-2 border-t border-[var(--sa-border)] pt-4">
          {index > 0 ? (
            <button type="button" className="sa-btn-secondary" onClick={() => go(sections[index - 1]?.id ?? SUMMARY_ID)}>
              <ArrowLeft className="h-4 w-4" aria-hidden /> {sections[index - 1]?.title}
            </button>
          ) : (
            <span />
          )}
          {index < sections.length - 1 && (
            <button type="button" className="sa-btn-primary" onClick={() => go(sections[index + 1]?.id ?? SUMMARY_ID)}>
              {sections[index + 1]?.title} <ArrowRight className="h-4 w-4" aria-hidden />
            </button>
          )}
        </div>

        {dirty && editable && (
          <div className="sticky bottom-3 z-10 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--sa-accent)] bg-white p-3 shadow-md">
            <span className="text-[14px]">You have unsaved changes{live.score ? ` · score now ${live.score.final.toFixed(1)}` : ""}.</span>
            <button type="button" className="sa-btn-primary" disabled={busy} onClick={() => void save()}>
              Save changes
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
