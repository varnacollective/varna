"use client";

import { useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, ArrowLeft, ArrowRight } from "lucide-react";
import { productsOf, PRODUCT_FIELDS } from "@/lib/assessment/products";
import { SECTIONS, type Answers } from "@/lib/assessment/questions";
import { scoreOf, withEdits, type Assembled, type ScoringEdits } from "@/lib/scoring/assemble";
import type { IndicatorId, ScoreResult } from "@/lib/scoring/calculate";
import { TIERS, type Evidence, type Tier } from "@/lib/scoring/framework";
import { mainProduct, tierFacts } from "@/lib/scoring/from-answers";
import type { ExaminedFile, RegisterRow } from "@/lib/scoring/register";
import { DOCUMENT_TYPES } from "@/lib/scoring/document-types";
import { isCertificateKind, type RegistryLookup, type RegistryResult } from "@/lib/scoring/registry";
import { ScoreWorkings } from "./breakdown";
import { Arrow, documentLines, FactCard, Line, plain, ScoreCard, SUMMARY_CLASS, TagLegend } from "./cards";
import { INDICATOR_LABELS } from "./labels";
import { AnswerValue, FlagList, IdChecks, RegistryCheck } from "./parts";
import { call, formatUsd, when } from "./request";
import { ALWAYS_FROM, REVIEW_SECTIONS, SUMMARY_ID, type ReviewSection } from "./sections";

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

/** Every question in the form: its number, wording, kind and section. */
const QUESTIONS = new Map(SECTIONS.flatMap((s) => s.questions.map((q) => [q.key, { ref: q.ref, label: q.label, kind: q.kind, section: `s${String(s.number)}` }] as const)));
/** Choice questions: the supplier picked a ready-made option, they didn't write it. */
const PICKED_WORD: Readonly<Partial<Record<string, string>>> = { single: "Picked:", select: "Picked:", multi: "Ticked:" };
const FIELD_LABEL = new Map(PRODUCT_FIELDS.map((f) => [f.key as string, f.label]));

/** Where a flag goes: one score's card, a business fact's card, or the section's list. */
function flagTarget(flag: string): { indicator: IndicatorId } | { fact: "tier" | "craft" } | null {
  const f = flag.replace(/^Hard stop: /, "");
  const id = /^([ECSGR]\d):/.exec(f)?.[1];
  if (id && id in INDICATOR_LABELS) return { indicator: id as IndicatorId };
  if (/^(ID check|GST portal|Udyam portal|FSSAI FoSCoS|MCA master data)\b/.test(f)) return { indicator: "G1" };
  if (f.startsWith("Tier")) return { fact: "tier" };
  if (f.startsWith("Craft-led")) return { fact: "craft" };
  return null;
}

/** "E1: something to decide" → "Something to decide" */
const flagText = (flag: string) => {
  const stop = flag.startsWith("Hard stop: ");
  const text = flag.replace(/^Hard stop: /, "").replace(/^([ECSGR]\d|Tier|Craft-led): /, "");
  return plain(`${stop ? "Hard stop: " : ""}${text.charAt(0).toUpperCase()}${text.slice(1)}`);
};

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
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {stats.map((s) => (
        <div key={s.label} className="rounded-lg border border-[var(--sa-border)] p-3">
          <dt className="text-[12px] text-[var(--sa-muted)]">{s.label}</dt>
          <dd className="text-[20px] font-semibold">{s.value}</dd>
        </div>
      ))}
    </dl>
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
  const business = { tier: inputs.tier, craftLed: inputs.craftLed, womenLed: inputs.womenLed };

  const sections = REVIEW_SECTIONS.filter((s) => s.id !== "s6" || inputs.craftLed);
  const [current, setCurrent] = useState<string>(sections[0]?.id ?? SUMMARY_ID);
  const index = Math.max(0, sections.findIndex((s) => s.id === current));
  const section: ReviewSection = sections[index] ?? (REVIEW_SECTIONS.at(-1) as ReviewSection);

  // ---- what belongs where -------------------------------------------------------------

  const flags = useMemo(() => {
    const byIndicator = new Map<IndicatorId, string[]>();
    const byFact = { tier: [] as string[], craft: [] as string[] };
    const general: string[] = [];
    for (const f of assembled.flags) {
      if (/^Claimed, not received\b/.test(f) || /^[^:]+\.[a-z0-9]{2,5} \(/i.test(f)) continue; // shown on the document's lines
      const target = flagTarget(f);
      if (!target) general.push(f);
      else if ("fact" in target) byFact[target.fact].push(f);
      else byIndicator.set(target.indicator, [...(byIndicator.get(target.indicator) ?? []), f]);
    }
    return { byIndicator, byFact, general };
  }, [assembled.flags]);

  const latest = useMemo(() => {
    const map = new Map<string, RegistryResult>();
    for (const r of [...props.registryResults].sort((a, b) => a.checkedAt.localeCompare(b.checkedAt))) map.set(`${r.kind}:${r.number}`, r);
    return map;
  }, [props.registryResults]);
  const unchecked = assembled.lookups.filter((l) => !latest.has(`${l.kind}:${l.number}`));

  const main = mainProduct(productsOf(answers.q2_products));
  const sizing = useMemo(() => tierFacts(answers, new Date()), [answers]);

  /** THEY SAID lines for a score's sources, and the question keys they cover. */
  const said = (sources: readonly string[]) => {
    const seen = new Set<string>();
    const keys = new Set<string>();
    const lines: React.ReactNode[] = [];
    for (const source of sources) {
      if (source.startsWith("file:") || source === "documents" || seen.has(source)) continue;
      seen.add(source);
      const field = /^q2_products\[\d+\]\.(\w+)$/.exec(source)?.[1] ?? /^product\.(\w+)$/.exec(source)?.[1];
      if (field || source === "q2_products") {
        keys.add("q2_products");
        const name = main?.product.name || "not marked";
        const value = field && main ? (main.product as unknown as Record<string, string>)[field] : null;
        lines.push(
          <Line key={source} kind="said">
            <span className="block text-[12px] text-[var(--sa-muted)]">2.1 Main product: {name}{field ? ` · ${FIELD_LABEL.get(field) ?? field}` : ""}</span>
            {field ? <strong>{value?.trim() || "not answered"}</strong> : <span>{name}</span>}
          </Line>,
        );
        continue;
      }
      const q = QUESTIONS.get(source);
      if (!q) continue;
      keys.add(source);
      lines.push(
        <Line key={source} kind="said">
          <span className="block text-[12px] text-[var(--sa-muted)]">{q.ref} {q.label}</span>
          <div className="flex flex-wrap items-baseline gap-x-1 font-medium">
            {PICKED_WORD[q.kind] && answers[source] !== undefined && answers[source] !== "" && <span className="font-normal text-[var(--sa-muted)]">{PICKED_WORD[q.kind]}</span>}
            <AnswerValue kind={q.kind} value={answers[source]} />
          </div>
        </Line>,
      );
    }
    return { lines, keys };
  };

  const docsFor = (id: IndicatorId, sources: readonly string[]): RegisterRow[] => {
    const named = new Set(sources.filter((s) => s.startsWith("file:")).map((s) => s.slice(5).replace(/#\d+$/, "")));
    return assembled.register.filter((r) => r.supports.includes(id) || named.has(r.fileName));
  };

  const registryLines = (lookups: readonly RegistryLookup[]) =>
    lookups.map((l) => {
      const certificate = isCertificateKind(l.kind);
      const result = latest.get(`${l.kind}:${l.number}`);
      const ok = result?.outcome === "matches";
      return (
        <Line key={`${l.kind}:${l.number}`} kind={certificate || !result ? "todo" : ok ? "checked" : "problem"}>
          <p className="mb-2">
            {certificate ? <>The certificate{l.number.startsWith("file ") ? "" : <> <strong>{l.number}</strong></>}</> : <strong>{l.number}</strong>} on the {l.portal.register}
            {certificate ? <span className="text-[var(--sa-muted)]"> · open it to see it&apos;s genuine</span> : !result && <span className="text-[var(--sa-muted)]"> · open it and say what it shows</span>}
          </p>
          <RegistryCheck lookup={l} latest={result} runId={runId} editable={editable} record={!certificate} />
          <div className="mt-2">
            <IdChecks checks={assembled.idChecks.filter((c) => c.detail.includes(l.number) || (l.kind === "gstin" && c.detail.includes(l.number.slice(2, 12))))} />
          </div>
        </Line>
      );
    });

  /** Certifications (R4): which documents count, why the others don't, and the rule. */
  const certificationsCard = (saidLines: ReactNode[], docs: readonly RegisterRow[]) => {
    const seen = docs.filter((d) => d.status === "Seen and read");
    const counts = (d: RegisterRow) => d.grade === "A";
    const isCertificate = (d: RegisterRow) => DOCUMENT_TYPES[d.type].gradeClass === "accredited";
    const certificates = new Set(seen.filter((d) => counts(d) && isCertificate(d)).map((d) => d.label)).size;
    const registrations = new Set(seen.filter((d) => counts(d) && !isCertificate(d)).map((d) => d.label)).size;
    const why = (d: RegisterRow) => d.issues.find((i) => !i.includes("not yet checked on the")) ?? "not proved well enough.";
    const lines = [
      ...saidLines,
      <Line key="docs" kind="doc">
        <ul className="flex flex-col gap-1">
          {seen.map((d) => (
            <li key={`${d.fileId}-${d.label}`}>
              {counts(d) ? <span className="font-medium text-[var(--sa-success-fg)]">✓ Counts</span> : <span className="font-medium text-[var(--sa-danger-fg,#b42318)]">✗ Doesn&apos;t count</span>}{" "}
              · <a className="underline" href={`/api/superadmin/scoring/files/${d.fileId}`} target="_blank" rel="noopener noreferrer">{d.fileName}</a>
              {!counts(d) && <span className="text-[var(--sa-muted)]">: {why(d)}</span>}
            </li>
          ))}
          {docs.filter((d) => d.status === "Claimed, not received").map((d) => (
            <li key={`claim-${d.label}`}>
              <span className="font-medium text-[var(--sa-danger-fg,#b42318)]">✗ Doesn&apos;t count</span> · {d.label}: ticked, but no document uploaded.
            </li>
          ))}
        </ul>
      </Line>,
    ];
    const reason = `How it works: no documents = 20 · registrations or 1 certificate = 40 · 2–3 certificates = 75 · 4 or more = 100. Only documents in date and in their name count. Here: ${String(registrations)} registration${registrations === 1 ? "" : "s"} and ${String(certificates)} certificate${certificates === 1 ? "" : "s"} count.`;
    return { lines, reason, attention: null, notApplicable: null };
  };

  /** Everything one score card shows, and whether it needs a look. */
  const cardOf = (id: IndicatorId) => {
    const proposal = assembled.proposals.indicators[id];
    const checklist = id === "G1" || id === "G3" ? assembled.proposals.checklists[id] : undefined;
    const sources = [...new Set([...(ALWAYS_FROM[id] ?? []), ...(proposal?.sources ?? []), ...(checklist ?? []).flatMap((p) => p.sources)])];
    const { lines: saidLines, keys } = said(sources);
    const docs = docsFor(id, sources);
    const cardFlags = flags.byIndicator.get(id) ?? [];
    const docFiles = new Set(docs.map((d) => d.fileName));
    const lookups = id === "G1" ? assembled.lookups : [];
    const certificates = assembled.certificateLinks.filter((l) => l.foundIn.some((f) => docFiles.has(f)));
    const attention =
      cardFlags[0] ? flagText(cardFlags[0]) + (cardFlags.length > 1 ? ` (+${String(cardFlags.length - 1)} more below)` : "")
      : lookups.some((l) => !latest.has(`${l.kind}:${l.number}`))
        ? "check the registration numbers on the government portals (below)."
      : docs.some((d) => d.issues.length > 0 || d.grade === "B") ? "a document above has a problem; decide if it should count."
      : null;
    if (id === "R4") return { ...certificationsCard(saidLines, docs), proposal, checklist, keys };
    const lines = [
      ...saidLines,
      ...docs.flatMap(documentLines),
      ...registryLines([...lookups, ...certificates]),
      ...cardFlags.slice(1).map((f) => <Line key={f} kind="problem">{flagText(f)}</Line>),
    ];
    const notApplicable = live.score && live.score.indicators[id] === null ? (id === "G3" ? "Not scored for Micro A businesses." : "Not scored: the business isn't craft-led.") : null;
    return { proposal, checklist, keys, lines, attention, notApplicable };
  };

  /** "Keep as it is": the reviewer saw the warning and keeps the card unchanged. */
  const kept = new Set(edits.kept ?? []);
  const keepFor = (key: string) => ({
    kept: kept.has(key),
    onKeep: (keep: boolean) => change({ ...edits, kept: keep ? [...kept, key] : [...kept].filter((k) => k !== key) }),
  });
  const toDo = (key: string, attention: string | null) => attention !== null && !kept.has(key);

  const scoreCard = (id: IndicatorId) => {
    const card = cardOf(id);
    return (
      <ScoreCard
        key={id}
        id={id}
        value={inputs.indicators[id]}
        score={live.score?.indicators[id]}
        notApplicable={card.notApplicable}
        changed={edits.indicators?.[id] !== undefined}
        reason={("reason" in card ? card.reason : undefined) ?? card.proposal?.reason ?? "Nothing in the answers or documents for this."}
        lines={card.lines}
        checklist={card.checklist}
        attention={card.attention}
        keep={keepFor(id)}
        business={business}
        editable={editable}
        onChange={(part) => setIndicator(id, part)}
        onReset={() => resetIndicator(id)}
      />
    );
  };

  const needsLook = (s: ReviewSection) => {
    const cards = s.indicators.filter((id) => toDo(id, cardOf(id).attention)).length;
    const facts = s.id === "s1" ? (["tier", "craft"] as const).filter((f) => toDo(f, flags.byFact[f][0] ?? null)).length : 0;
    return cards + facts + (s.id === SUMMARY_ID ? flags.general.length : 0);
  };

  // ---- edits ---------------------------------------------------------------------------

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
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // ---- the section ---------------------------------------------------------------------


  const saidKeys = (keys: readonly string[]) => said(keys).lines;
  const yesNo = (v: boolean) => (v ? "Yes" : "No");
  const factEditor = (key: "craftLed" | "materialInnovation" | "womenLed", label: string) => (
    <label className="flex items-center gap-2">
      <input type="checkbox" className="h-4 w-4" checked={inputs[key]} onChange={(e) => change({ ...edits, [key]: e.target.checked })} />
      {label}
    </label>
  );

  const facts = section.id === "s1" && (
    <>
      <FactCard
        title="Business size (tier)"
        ask="How big is the business?"
        value={inputs.tier ?? "Not set"}
        lines={[
          ...saidKeys(["q1_14_turnover", "q1_15_workers_count", "q1_3_year_founded"]),
          <Line key="rule" kind="result">
            Size goes by turnover: Micro A up to ₹3 crore · Micro B up to ₹10 crore · Small up to ₹100 crore · Medium up to ₹500 crore.
            {sizing.proposal.tier && <> Their turnover makes it <strong>{sizing.proposal.tier}</strong>.</>}
          </Line>,
          ...sizing.checks.filter((c) => !c.changesScore).map((c) => (
            <Line key={c.by} kind="limited">
              But {c.what} fit {c.tier ?? "above Medium"}. This doesn&apos;t change the score, so nothing to do.
            </Line>
          )),
          ...flags.byFact.tier.slice(1).map((f) => <Line key={f} kind="problem">{flagText(f)}</Line>),
        ]}
        attention={flags.byFact.tier[0] ? flagText(flags.byFact.tier[0]) : null}
        keep={keepFor("tier")}
        changed={inputs.tier !== assembled.proposed.tier}
        editable={editable}
        editor={
          <div className="flex items-center gap-2">
            <label htmlFor="tier" className="font-medium">Tier</label>
            <select id="tier" className="sa-input" value={inputs.tier ?? ""} onChange={(e) => change({ ...edits, tier: e.target.value as Tier })}>
              {inputs.tier === null && <option value="">Choose</option>}
              {TIERS.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </div>
        }
      />
      <FactCard
        title="Craft-led"
        ask="Craft businesses get a fourth set of scores, for craft (section 6)."
        value={yesNo(inputs.craftLed)}
        lines={[...saidKeys(["q1_10_description", "q6_1_craft_forms"]), ...flags.byFact.craft.slice(1).map((f) => <Line key={f} kind="problem">{flagText(f)}</Line>)]}
        attention={flags.byFact.craft[0] ? flagText(flags.byFact.craft[0]) : null}
        keep={keepFor("craft")}
        changed={inputs.craftLed !== assembled.proposed.craftLed}
        editable={editable}
        editor={factEditor("craftLed", "Craft-led")}
      />
      <FactCard
        title="Women-led"
        ask="Women-led businesses get +10 on Gender inclusion."
        value={yesNo(inputs.womenLed)}
        lines={saidKeys(["q1_11_women_owned"])}
        attention={null}
        changed={inputs.womenLed !== assembled.proposed.womenLed}
        editable={editable}
        editor={factEditor("womenLed", "Women-led")}
      />
      <FactCard
        title="Material innovation"
        ask="Gives no points; with craft-led it can earn the Intersection Supplier label."
        value={yesNo(inputs.materialInnovation)}
        lines={[<Line key="rule" kind="result">Yes only when 1.10 includes “Innovation-led”.</Line>]}
        attention={null}
        changed={inputs.materialInnovation !== assembled.proposed.materialInnovation}
        editable={editable}
        editor={factEditor("materialInnovation", "Material innovation")}
      />
    </>
  );

  const toLook = sections.filter((s) => s.id !== SUMMARY_ID).flatMap((s) => {
    const items = [...s.indicators.filter((id) => toDo(id, cardOf(id).attention)).map((id) => INDICATOR_LABELS[id].name), ...(s.id === "s1" ? (["tier", "craft"] as const).filter((f) => toDo(f, flags.byFact[f][0] ?? null)).map(() => "Business facts") : [])];
    return items.length > 0 ? [{ section: s, items: [...new Set(items)] }] : [];
  });

  return (
    <div className="flex flex-col gap-4 [&_a]:cursor-pointer [&_button:disabled]:cursor-not-allowed [&_button:not(:disabled)]:cursor-pointer [&_input[type=checkbox]]:cursor-pointer [&_select]:cursor-pointer [&_summary]:cursor-pointer">
      <nav aria-label="Review sections" className="sticky top-0 z-20 -mx-1 flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-[var(--sa-border)] bg-[var(--sa-canvas)] px-1 py-2">
        <ol className="flex flex-1 gap-1.5 overflow-x-auto md:flex-wrap md:overflow-visible">
          {sections.map((s, i) => {
            const count = needsLook(s);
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
                  {count > 0 && <span className="rounded-full bg-[var(--sa-warning-tint)] px-1.5 text-[11px] font-semibold text-[var(--sa-warning-fg)]" aria-label={`${String(count)} to look at`}>{count}</span>}
                </button>
              </li>
            );
          })}
        </ol>
        <p className="shrink-0 text-[13px]" aria-live="polite">
          {live.score ? <>Score so far <strong className="text-[16px]">{live.score.final.toFixed(1)}</strong> <span className="text-[var(--sa-muted)]">{live.score.band}</span></> : <span className="text-[var(--sa-muted)]">No score yet</span>}
        </p>
      </nav>

      <div className="flex max-w-[900px] flex-col gap-4">
        {props.error && <p role="alert" className="sa-card p-4 text-[14px] text-[var(--sa-danger-fg,#b42318)]">{props.error}</p>}

        <header className="flex flex-col gap-2">
          <h2 className="text-[22px] font-semibold">{section.number ? `${String(index + 1)}. ` : ""}{section.title}</h2>
          {section.id === SUMMARY_ID ? (
            <p className="text-[14px] text-[var(--sa-muted)]">The final score, what&apos;s left to look at, and approval.</p>
          ) : (
            <>
              <p className="text-[14px] text-[var(--sa-muted)]">
                This part gives {section.indicators.length} score{section.indicators.length === 1 ? "" : "s"}. Each one shows what the supplier told us, what proves it, and how we got the points (ⓘ).
              </p>
              <TagLegend />
            </>
          )}
        </header>

        {section.id !== SUMMARY_ID && (
          <>
            {facts && <h3 className="mt-1 font-semibold">About the business</h3>}
            {facts}
            {facts && <h3 className="mt-2 font-semibold">Scores</h3>}
            {section.indicators.map(scoreCard)}
          </>
        )}

        {section.id === SUMMARY_ID && (
          <>
            <section aria-labelledby="score" className="sa-card flex flex-col gap-3 rounded-xl p-4">
              <h3 id="score" className="font-semibold">Final score</h3>
              <ScoreBox score={live.score} problems={live.problems} />
              {live.score && <ScoreWorkings score={live.score} />}
            </section>

            <section aria-labelledby="left" className="sa-card flex flex-col gap-2 rounded-xl p-4">
              <h3 id="left" className="font-semibold">Still to look at</h3>
              {toLook.length === 0 && flags.general.length === 0 ? (
                <p className="text-[14px] text-[var(--sa-success-fg)]">Nothing left. Every part looks right.</p>
              ) : (
                <ul className="flex flex-col gap-1 text-[14px]">
                  {toLook.map((t) => (
                    <li key={t.section.id} className="flex flex-wrap items-center gap-2">
                      <AlertTriangle className="h-4 w-4 text-[var(--sa-warning-fg)]" aria-hidden />
                      <button type="button" className="font-medium underline" onClick={() => go(t.section.id)}>{t.section.title}</button>
                      <span className="text-[var(--sa-muted)]">{t.items.join(", ")}</span>
                    </li>
                  ))}
                </ul>
              )}
              <FlagList flags={flags.general} />
            </section>

            {scoreCard("R4")}

            <section aria-labelledby="risk" className="sa-card flex flex-col gap-3 rounded-xl p-4">
              <h3 id="risk" className="font-semibold">Points taken off for risks</h3>
              <ul className="flex flex-col gap-1 text-[14px]">
                {assembled.proposals.deductions.length === 0 && <li className="text-[var(--sa-muted)]">None.</li>}
                {assembled.proposals.deductions.map((d) => (
                  <li key={`${d.block}-${d.label}`}>
                    <strong>−{d.points} {d.label}</strong> <span className="text-[var(--sa-muted)]">({d.block === "RK1" ? "regulatory" : "material"})</span>: {d.reason}
                  </li>
                ))}
              </ul>
              {editable && (
                <div className="grid gap-3 sm:grid-cols-2">
                  {(["rk1Deduction", "rk3Deduction"] as const).map((key) => (
                    <div key={key} className="flex flex-col gap-1">
                      <label htmlFor={key} className="text-[12px] font-medium">{key === "rk1Deduction" ? "Regulatory: total taken off (0–100)" : "Material: total taken off (0–100)"}</label>
                      <input
                        id={key}
                        type="number"
                        min={0}
                        max={100}
                        className="sa-input"
                        value={inputs[key]}
                        onChange={(e) => {
                          const n = Number(e.target.value);
                          if (Number.isFinite(n) && n >= 0 && n <= 100) change({ ...edits, [key]: n });
                        }}
                      />
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section aria-labelledby="approve" className="sa-card flex flex-col gap-3 rounded-xl p-4">
              <h3 id="approve" className="font-semibold">Approve</h3>
              {props.status === "approved" ? (
                <p className="text-[14px]">
                  <span className="sa-pill sa-pill-active">Approved</span> by {props.approval.by ?? "—"}, {props.approval.at ? when(props.approval.at) : "—"}
                  {props.approval.note && `: ${props.approval.note}`}
                </p>
              ) : editable ? (
                <>
                  {unchecked.length > 0 && (
                    <p className="text-[14px]">
                      {unchecked.length} registration number{unchecked.length === 1 ? "" : "s"} still to check on the government portals, in{" "}
                      <button type="button" className="underline" onClick={() => go("s5")}>Sourcing and compliance</button>.
                    </p>
                  )}
                  <label htmlFor="approval-note" className="text-[12px] font-medium">Note{assembled.hardStops.length > 0 ? " (needed: there are hard stops)" : " (optional)"}</label>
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

            <details className="group sa-card rounded-xl p-4 text-[13px]">
              <summary className={`${SUMMARY_CLASS} font-semibold`}><Arrow />AI used: {formatUsd(props.costUsd)}, scored {when(props.createdAt)}</summary>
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
