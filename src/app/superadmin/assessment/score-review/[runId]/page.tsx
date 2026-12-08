import { notFound } from "next/navigation";
import { ClipboardCheck } from "lucide-react";
import { z } from "zod/v4";
import PageHeader from "@/components/ListUpload/PageHeader";
import ReviewView from "@/components/ScoreReview/ReviewView";
import { loadReview } from "@/lib/scoring-runs/server";

export const metadata = { title: "Score review" };
export const dynamic = "force-dynamic";

export default async function ScoreReviewPage({ params }: PageProps<"/superadmin/assessment/score-review/[runId]">) {
  const { runId } = await params;
  if (!z.uuid().safeParse(runId).success) notFound();
  const review = await loadReview(runId, new Date());
  if (!review) notFound();
  const { run } = review;
  return (
    <div className="flex w-full flex-col gap-6">
      <PageHeader
        icon={ClipboardCheck}
        title={review.enterprise}
        subtitle={`Sutra score review${review.brand && review.brand !== review.enterprise ? ` · ${review.brand}` : ""} · framework ${run.framework_version}`}
        back={{ href: "/superadmin/assessment/score-review", label: "Back to score review" }}
      />
      <ReviewView
        runId={run.id}
        status={run.status}
        createdAt={run.created_at}
        costUsd={run.cost_usd}
        error={run.error}
        approval={{ by: run.approved_by, at: run.approved_at, note: run.approval_note }}
        answers={review.answers}
        assembled={review.assembled}
        exams={review.exams}
        files={review.files}
        edits={review.edits}
        registryResults={review.registryResults}
        aiRuns={review.aiRuns}
      />
    </div>
  );
}
