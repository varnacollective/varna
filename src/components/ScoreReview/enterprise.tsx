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

/** "1.13 Yearly sales (turnover): “₹3 crore to ₹10 crore per year”" */
function Said({ answers, keys }: { answers: Answers; keys: readonly string[] }) {
  return (
    <ul className="flex flex-col gap-0.5">
      {keys.map((key) => {
        const q = QUESTION.get(key);
        const text = answerText(answers, key);
        return (
          <li key={key}>
            <span className="text-[var(--sa-muted)]">{q ? `${q.ref} ${q.label}: ` : `${key}: `}</span>
            {text ? `“${text}”` : <em>not answered</em>}
          </li>
        );
      })}
    </ul>
  );
}

function Item({ title, children, why, effect, changedFrom }: { title: string; children: React.ReactNode; why: React.ReactNode; effect: React.ReactNode; changedFrom: string | null }) {
  return (
    <div className="flex flex-col gap-2 border-b border-[var(--sa-border)] pb-4 last:border-0 last:pb-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-medium">{title}</p>
        {children}
      </div>
      {changedFrom !== null && <p className="text-[13px]"><span className="sa-pill sa-pill-pending">Changed by you</span> The questionnaire answers gave: {changedFrom}.</p>}
      <div className="text-[13px]">
        <p className="font-medium">Why</p>
        {why}
      </div>
      <div className="text-[13px]">
        <p className="font-medium">What it changes</p>
        {effect}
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
    <label className="flex items-center gap-2 text-[14px]">
      <input type="checkbox" checked={value[key]} disabled={!editable} onChange={(e) => onChange({ [key]: e.target.checked })} />
      {label}
    </label>
  );

  return (
    <section aria-labelledby="enterprise" className="sa-card flex flex-col gap-4 p-4">
      <div>
        <h3 id="enterprise" className="font-semibold">How this business is scored</h3>
        <p className="text-[13px] text-[var(--sa-muted)]">Set from the questionnaire answers. Confirm them; change one only if the answers or documents clearly say otherwise.</p>
      </div>

      <Item
        title="Tier"
        why={
          <>
            <Said answers={answers} keys={["q1_14_turnover"]} />
            <p className="mt-1">Turnover sets the tier. Workers and years are only a cross-check (a yellow flag above if they point elsewhere):</p>
            <Said answers={answers} keys={["q1_15_workers_count", "q1_3_year_founded"]} />
            <div className="mt-2 overflow-x-auto">
              <table className="w-full min-w-[320px] text-left text-[12px]">
                <caption className="sr-only">Tier limits</caption>
                <thead>
                  <tr className="text-[var(--sa-muted)]"><th scope="col" className="pr-3 font-normal">Tier</th><th scope="col" className="pr-3 font-normal">Turnover up to</th><th scope="col" className="pr-3 font-normal">Workers up to</th><th scope="col" className="font-normal">Years up to</th></tr>
                </thead>
                <tbody>
                  {TIER_LIMITS.map((t) => (
                    <tr key={t.tier} className={t.tier === value.tier ? "font-semibold" : ""}>
                      <th scope="row" className="pr-3 font-[inherit]">{t.tier}</th>
                      <td className="pr-3">₹{t.turnover} crore</td>
                      <td className="pr-3">{Number.isFinite(t.employees) ? t.employees : "any"}</td>
                      <td>{Number.isFinite(t.years) ? t.years : "any"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        }
        effect={<p>Only Responsible sourcing (G3): it isn&apos;t scored for Micro A. Governance is now {governance(value.tier)}{value.tier === "Micro A" ? "" : ` (Micro A: ${governance("Micro A")})`}.</p>}
        changedFrom={value.tier !== proposed.tier ? (proposed.tier ?? "no tier") : null}
      >
        <div className="flex items-center gap-2">
          <label htmlFor="tier" className="sr-only">Tier</label>
          <select id="tier" className="sa-input" value={value.tier ?? ""} disabled={!editable} onChange={(e) => onChange({ tier: e.target.value as Tier })}>
            {value.tier === null && <option value="">Choose</option>}
            {TIERS.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </div>
      </Item>

      <Item
        title="Craft-led"
        why={
          <>
            <Said answers={answers} keys={["q1_10_description", "q6_1_craft_forms"]} />
            <p className="mt-1">Craft-led when 1.10 includes “Craft-based production” or “we combine more than one”.</p>
          </>
        }
        effect={
          <p>
            {value.craftLed ? "Adds" : "Would add"} the Craft pillar (section 6: C1–C3). Impact is then 25% each of Environment, Social, Governance and Craft, instead of a third each of Environment, Social and Governance.
          </p>
        }
        changedFrom={value.craftLed !== proposed.craftLed ? yesNo(proposed.craftLed) : null}
      >
        {toggle("craftLed", "Craft-led")}
      </Item>

      <Item
        title="Material innovation"
        why={
          <>
            <Said answers={answers} keys={["q1_10_description"]} />
            <p className="mt-1">Only when 1.10 includes “Innovation-led”. “Sustainable materials” is different.</p>
          </>
        }
        effect={<p>No points. With craft-led, Craft authenticity (C1) of {INTERSECTION.C1}+ and Sustainable material (E2) of {INTERSECTION.E2}+, the business is labelled an Intersection Supplier.</p>}
        changedFrom={value.materialInnovation !== proposed.materialInnovation ? yesNo(proposed.materialInnovation) : null}
      >
        {toggle("materialInnovation", "Material innovation")}
      </Item>

      <Item
        title="Women-led"
        why={<Said answers={answers} keys={["q1_11_women_owned"]} />}
        effect={<p>+{WOMEN_LED_BONUS} on Gender inclusion (S2), up to 100. Nothing checks this yet: if a document clearly shows otherwise, untick it.</p>}
        changedFrom={value.womenLed !== proposed.womenLed ? yesNo(proposed.womenLed) : null}
      >
        {toggle("womenLed", "Women-led")}
      </Item>
    </section>
  );
}
