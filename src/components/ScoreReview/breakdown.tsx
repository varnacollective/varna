import type { IndicatorId, ScoreResult } from "@/lib/scoring/calculate";
import { BANDS, RK2_INDICATORS, WEIGHTS } from "@/lib/scoring/framework";
import { Arrow, SUMMARY_CLASS } from "./cards";
import { percent } from "./explain";
import { INDICATOR_LABELS } from "./labels";

/**
 * The final score worked out step by step, from the same weights the
 * calculator uses: each pillar from its scores, Impact from the pillars,
 * then Readiness and Risk, then the final score and its band.
 */

const fixed = (n: number) => n.toFixed(1);

interface Row {
  label: string;
  points: number;
  share: number;
}

function Sum({ title, rows, total, note }: { title: string; rows: readonly Row[]; total: number; note?: string }) {
  return (
    <details className="group rounded-lg border border-[var(--sa-border)] p-3 text-[13px]">
      <summary className={SUMMARY_CLASS}>
        <Arrow />
        <span className="font-medium">{title}</span><span>= <strong>{fixed(total)}</strong></span>
      </summary>
      {note && <p className="mt-2 text-[var(--sa-muted)]">{note}</p>}
      <div className="mt-2 overflow-x-auto">
        <table className="w-full min-w-[320px] text-left">
          <caption className="sr-only">How {title} is worked out</caption>
          <thead>
            <tr className="text-[var(--sa-muted)]">
              <th scope="col" className="py-1 pr-3 font-normal">Part</th>
              <th scope="col" className="py-1 pr-3 text-right font-normal">Points</th>
              <th scope="col" className="py-1 pr-3 text-right font-normal">× Weight</th>
              <th scope="col" className="py-1 text-right font-normal">= Adds</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.label} className="border-t border-[var(--sa-border)]">
                <th scope="row" className="py-1 pr-3 font-normal">{r.label}</th>
                <td className="py-1 pr-3 text-right">{fixed(r.points)}</td>
                <td className="py-1 pr-3 text-right">{percent(r.share)}</td>
                <td className="py-1 text-right">{(r.points * r.share).toFixed(2)}</td>
              </tr>
            ))}
            <tr className="border-t border-[var(--sa-border)] font-semibold">
              <th scope="row" className="py-1 pr-3">Total</th>
              <td colSpan={3} className="py-1 text-right">{fixed(total)}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </details>
  );
}

export function ScoreWorkings({ score }: { score: ScoreResult }) {
  const points = (id: IndicatorId) => score.indicators[id]?.effective ?? 0;
  const rows = (weights: Readonly<Record<string, number>>): Row[] =>
    Object.entries(weights).map(([id, share]) => ({ label: `${INDICATOR_LABELS[id as IndicatorId].name} (${id})`, points: points(id as IndicatorId), share }));

  const craft = score.pillars.C !== null;
  const impactWeights: Readonly<Record<string, number>> = craft ? WEIGHTS.IMPACT_CRAFT : WEIGHTS.IMPACT;
  const pillarName: Readonly<Record<string, string>> = { E: "Environment", S: "Social", G: "Governance", C: "Craft" };
  const pillarPoints: Readonly<Record<string, number>> = { E: score.pillars.E, S: score.pillars.S, G: score.pillars.G, C: score.pillars.C ?? 0 };
  const verified = RK2_INDICATORS.filter((id) => score.indicators[id]?.evidence === "Third-Party Verified").length;

  return (
    <div className="flex flex-col gap-2">
      <p className="text-[13px] text-[var(--sa-muted)]">Each score&apos;s points are already multiplied by its proof (full, ¾ or ½). Open a line to see the sum.</p>
      <Sum title="Environment" rows={rows(WEIGHTS.E)} total={score.pillars.E} />
      <Sum title="Social" rows={rows(WEIGHTS.S)} total={score.pillars.S} note="Gender inclusion includes the women-led +10." />
      <Sum
        title="Governance"
        rows={rows(score.tier === "Micro A" ? WEIGHTS.G_MICRO_A : WEIGHTS.G)}
        total={score.pillars.G}
        {...(score.tier === "Micro A" ? { note: "Micro A: Responsible sourcing (G3) isn't scored." } : {})}
      />
      {craft && <Sum title="Craft" rows={rows(WEIGHTS.C)} total={score.pillars.C ?? 0} />}
      <Sum
        title="Impact"
        rows={Object.entries(impactWeights).map(([p, share]) => ({ label: pillarName[p] ?? p, points: pillarPoints[p] ?? 0, share }))}
        total={score.impact}
        note={craft ? "Craft-led: a quarter each of the four pillars." : "A third each of the three pillars."}
      />
      <Sum title="Readiness" rows={rows(WEIGHTS.R)} total={score.readiness} />
      <Sum
        title="Risk"
        rows={[
          { label: "Regulatory (RK1): 100 minus the regulatory deductions", points: score.risk.RK1, share: WEIGHTS.RISK.RK1 },
          { label: `Data reliability (RK2): ${String(verified)} of ${String(RK2_INDICATORS.length)} Environment and Social scores verified by a third party`, points: score.risk.RK2, share: WEIGHTS.RISK.RK2 },
          { label: "Material (RK3): 100 minus the material deductions", points: score.risk.RK3, share: WEIGHTS.RISK.RK3 },
        ]}
        total={score.risk.score}
      />
      <Sum
        title="Final score"
        rows={[
          { label: "Impact", points: score.impact, share: WEIGHTS.FINAL.impact },
          { label: "Readiness", points: score.readiness, share: WEIGHTS.FINAL.readiness },
          { label: "Risk", points: score.risk.score, share: WEIGHTS.FINAL.risk },
        ]}
        total={score.final}
        note={`Band: ${BANDS.map((b) => (Number.isFinite(b.min) ? `${b.band} ${String(b.min)}+` : `${b.band} below 40`)).join(" · ")}. This one: ${score.band}.`}
      />
    </div>
  );
}
