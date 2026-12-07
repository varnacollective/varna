import { ClipboardCheck } from "lucide-react";
import PageHeader from "@/components/ListUpload/PageHeader";
import RunList from "@/components/ScoreReview/RunList";
import { listHotels } from "@/lib/list-uploads/hotel-queries";
import { listForScoring } from "@/lib/scoring-runs/server";

export const metadata = { title: "Score review" };
export const dynamic = "force-dynamic";

export default async function ScoreReviewListPage() {
  const [items, hotels] = await Promise.all([listForScoring(), listHotels()]);
  return (
    <div className="flex w-full flex-col gap-6">
      <PageHeader
        icon={ClipboardCheck}
        title="Score review"
        subtitle="Score a submitted assessment: the AI reads the documents and proposes each indicator; you check, change and approve."
        back={{ href: "/superadmin", label: "Back to dashboard" }}
      />
      <RunList items={items} hotelNames={Object.fromEntries(hotels.map((h) => [h.id, h.name]))} />
    </div>
  );
}
