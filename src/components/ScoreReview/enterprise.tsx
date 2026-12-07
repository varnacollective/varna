"use client";

import { SECTIONS, type Answers } from "@/lib/assessment/questions";
import { INTERSECTION, TIER_LIMITS, TIERS, WEIGHTS, WOMEN_LED_BONUS, type Tier } from "@/lib/scoring/framework";
import { percent } from "./explain";

/**
 * The four facts about the business that change how it's scored. Each shows
 * the questionnaire answer it came from and what it changes, so the reviewer
 * can confirm it, or change it when the answers or documents say otherwise.
 */

export interface BusinessFacts {
  tier: Tier | null;
  craftLed: boolean;
  materialInnovation: boolean;
  womenLed: boolean;
}

const QUESTION = new Map(SECTIONS.flatMap((s) => s.questions.map((q) => [q.key, q] as const)));

function answerText(answers: Answers, key: string): string {
  const value = answers[key];
  if (Array.isArray(value)) return value.filter((v): v is string => typeof v === "string").join("; ");
  if (typeof value === "string") return value.trim();
  if (typeof value === "number") return String(value);
  return "";
}

/** “1.13: ₹3 crore to ₹10 crore per year” */
function Said({ answers, keys }: { answers: Answers; keys: readonly string[] }) {
  return (
    <>
      {keys.map((key, i) => {
        const q = QUESTION.get(key);
        const text = answerText(answers, key);
        return (
          <span key={key}>
            {i > 0 && " · "}
            <span className="text-[var(--sa-muted)]" title={q?.label}>{q ? q.ref : key}: </span>
            {text ? `“${text}”` : <em>not answered</em>}
          </span>
        );
      })}
    </>
  );
}

function Row({ control, from, effect, changedFrom, extra }: { control: React.ReactNode; from: React.ReactNode; effect: string; changedFrom: string | null; extra?: React.ReactNode }) {
  return (
    <div className="grid gap-x-4 gap-y-1 border-t border-[var(--sa-border)] py-2.5 text-[13px] first:border-0 md:grid-cols-[200px_1fr]">
      <div className="flex items-start">{control}</div>
      <div className="flex min-w-0 flex-col gap-0.5">
        <p className="break-words">{from}</p>
        <p className="text-[12px] text-[var(--sa-muted)]">{effect}</p>
        {changedFrom !== null && <p className="text-[12px]"><span className="sa-pill sa-pill-pending">Changed by you</span> The answers gave: {changedFrom}.</p>}
        {extra}
      </div>
    </div>
  );
}

const yesNo = (v: boolean) => (v ? "yes" : "no");

export function EnterpriseBox({ answers, value, proposed, editable, onChange }: { answers: Answers; value: BusinessFacts; proposed: BusinessFacts; editable: boolean; onChange: (part: Partial<BusinessFacts>) => void }) {
  const governance = (tier: Tier | null) => {
    const w: Readonly<Record<string, number>> = tier === "Micro A" ? WEIGHTS.G_MICRO_A : WEIGHTS.G;
    return Object.entries(w).map(([id, share]) => `${percent(share)} ${id}`).join(" + ");
  };
  const toggle = (key: "craftLed" | "materialInnovation" | "womenLed", label: string) => (
    <label className="flex items-center gap-2 font-medium">
      <input type="checkbox" className="h-4 w-4" checked={value[key]} disabled={!editable} onChange={(e) => onChange({ [key]: e.target.checked })} />
      {label}
    </label>
  );

  return (
    <section aria-labelledby="enterprise" className="sa-card flex flex-col p-4">
      <h3 id="enterprise" className="font-semibold">How this business is scored</h3>
      <p className="mb-1 text-[12px] text-[var(--sa-muted)]">Set from their answers. Confirm; change only if the answers or documents clearly say otherwise.</p>

      <Row
        control={
          <div className="flex items-center gap-2">
            <label htmlFor="tier" className="font-medium">Tier</label>
            <select id="tier" className="sa-input text-[13px]" value={value.tier ?? ""} disabled={!editable} onChange={(e) => onChange({ tier: e.target.value as Tier })}>
              {value.tier === null && <option value="">Choose</option>}
              {TIERS.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </div>
        }
        from={<><Said answers={answers} keys={["q1_14_turnover"]} /> <span className="text-[var(--sa-muted)]">(sets it; workers and age only cross-check)</span></>}
        effect={`Only decides if Responsible sourcing (G3) counts. Governance = ${governance(value.tier)}${value.tier === "Micro A" ? "" : `; Micro A: ${governance("Micro A")}`}.`}
        changedFrom={value.tier !== proposed.tier ? (proposed.tier ?? "no tier") : null}
        extra={
          <details className="text-[12px]">
            <summary className="cursor-pointer text-[var(--sa-accent)]">Tier limits</summary>
            <table className="mt-1 text-left">
              <caption className="sr-only">Tier limits</caption>
              <thead>
                <tr className="text-[var(--sa-muted)]"><th scope="col" className="pr-4 font-normal">Tier</th><th scope="col" className="pr-4 font-normal">Turnover up to</th><th scope="col" className="pr-4 font-normal">Workers</th><th scope="col" className="font-normal">Years</th></tr>
              </thead>
              <tbody>
                {TIER_LIMITS.map((t) => (
                  <tr key={t.tier} className={t.tier === value.tier ? "font-semibold" : ""}>
                    <th scope="row" className="pr-4 font-[inherit]">{t.tier}</th>
                    <td className="pr-4">₹{t.turnover} cr</td>
                    <td className="pr-4">{Number.isFinite(t.employees) ? `≤ ${String(t.employees)}` : "any"}</td>
                    <td>{Number.isFinite(t.years) ? `≤ ${String(t.years)}` : "any"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-1"><Said answers={answers} keys={["q1_15_workers_count", "q1_3_year_founded"]} /></p>
          </details>
        }
      />
      <Row
        control={toggle("craftLed", "Craft-led")}
        from={<Said answers={answers} keys={["q1_10_description", "q6_1_craft_forms"]} />}
        effect="Adds the Craft pillar (section 6). Impact becomes 25% each of Environment, Social, Governance and Craft, instead of a third each of the first three."
        changedFrom={value.craftLed !== proposed.craftLed ? yesNo(proposed.craftLed) : null}
      />
      <Row
        control={toggle("materialInnovation", "Material innovation")}
        from={<>Only when 1.10 includes “Innovation-led” (“Sustainable materials” is different).</>}
        effect={`No points. With craft-led, C1 ≥ ${String(INTERSECTION.C1)} and E2 ≥ ${String(INTERSECTION.E2)}, it earns the Intersection Supplier label.`}
        changedFrom={value.materialInnovation !== proposed.materialInnovation ? yesNo(proposed.materialInnovation) : null}
      />
      <Row
        control={toggle("womenLed", "Women-led")}
        from={<Said answers={answers} keys={["q1_11_women_owned"]} />}
        effect={`+${String(WOMEN_LED_BONUS)} on Gender inclusion (S2). Not checked against documents yet.`}
        changedFrom={value.womenLed !== proposed.womenLed ? yesNo(proposed.womenLed) : null}
      />
    </section>
  );
}
