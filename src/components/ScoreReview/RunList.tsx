"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ScoringListItem } from "@/lib/scoring-runs/server";
import { call, when } from "./request";

const STATUS: Record<string, { label: string; pill: string }> = {
  running: { label: "Scoring…", pill: "sa-pill-pending" },
  ready: { label: "To review", pill: "sa-pill-sent" },
  failed: { label: "Failed", pill: "sa-pill-declined" },
  approved: { label: "Approved", pill: "sa-pill-active" },
};

/** Submitted assessments: score one, or open its review. */
export default function RunList({ items, hotelNames }: { items: ScoringListItem[]; hotelNames: Record<string, string> }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function score(invitationId: string) {
    setBusy(invitationId);
    setError(null);
    const result = await call("POST", "/api/superadmin/scoring/runs", { invitationId });
    setBusy(null);
    const runId = result.ok && typeof result.data === "object" && result.data !== null && "runId" in result.data ? result.data.runId : null;
    if (typeof runId === "string") {
      router.push(`/superadmin/assessment/score-review/${runId}`);
      return;
    }
    setError(result.ok ? "Scoring didn't return a run." : result.error);
    router.refresh();
  }

  if (items.length === 0) return <p className="sa-card p-6 text-[14px] text-[var(--sa-muted)]">No submitted assessments yet.</p>;

  return (
    <div className="flex flex-col gap-3">
      {error && <p role="alert" className="text-[13px] text-[var(--sa-danger-fg,#b42318)]">{error}</p>}
      {busy && <p role="status" className="text-[13px] text-[var(--sa-muted)]">Scoring: the AI is reading every document. This takes one to three minutes.</p>}
      <div className="sa-card overflow-x-auto">
        <table className="sa-table w-full min-w-[640px]">
          <caption className="sr-only">Submitted assessments</caption>
          <thead>
            <tr>
              <th scope="col">Supplier</th>
              <th scope="col">Hotel</th>
              <th scope="col">Submitted</th>
              <th scope="col">Score</th>
              <th scope="col"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => {
              const status = item.run ? STATUS[item.run.status] : null;
              return (
                <tr key={item.invitationId}>
                  <td>
                    <div className="font-medium">{item.enterprise}</div>
                    {item.brand && item.brand !== item.enterprise && <div className="text-[12px] text-[var(--sa-muted)]">{item.brand}</div>}
                  </td>
                  <td>{item.clientId ? (hotelNames[item.clientId] ?? item.clientId) : "Varna Collective"}</td>
                  <td>{item.submittedAt ? when(item.submittedAt) : "—"}</td>
                  <td>{status ? <span className={`sa-pill ${status.pill}`}>{status.label}</span> : <span className="text-[var(--sa-muted)]">Not scored</span>}</td>
                  <td>
                    <div className="flex flex-wrap justify-end gap-2">
                      {item.run && item.run.status !== "running" && (
                        <Link className="sa-btn-secondary" href={`/superadmin/assessment/score-review/${item.run.id}`}>
                          Open
                        </Link>
                      )}
                      <button type="button" className={item.run ? "sa-btn-secondary" : "sa-btn-primary"} disabled={busy !== null} onClick={() => void score(item.invitationId)}>
                        {busy === item.invitationId ? "Scoring…" : item.run ? "Score again" : "Score"}
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
