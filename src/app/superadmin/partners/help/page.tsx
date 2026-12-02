import Link from "next/link";
import { MessageCircleQuestion } from "lucide-react";
import PageHeader from "@/components/ListUpload/PageHeader";
import FaqView from "@/components/SupplierHelp/FaqView";
import QuestionsView from "@/components/SupplierHelp/QuestionsView";
import SettingsView from "@/components/SupplierHelp/SettingsView";
import { listHotels } from "@/lib/list-uploads/hotel-queries";
import { faqSuggestions, listFaq, listQuestions, openQuestionCount, readSettings, spendThisMonth } from "@/lib/supplier-help/admin";
import { helpExecutor } from "@/lib/supplier-help/config";

export const metadata = { title: "Supplier help" };

const TABS = [
  { id: "questions", label: "Questions" },
  { id: "faq", label: "FAQ" },
  { id: "settings", label: "Settings & spend" },
] as const;
type Tab = (typeof TABS)[number]["id"];

function pick(value: string | string[] | undefined): string | undefined {
  return typeof value === "string" ? value : undefined;
}

export default async function SupplierHelpPage({ searchParams }: PageProps<"/superadmin/partners/help">) {
  const params = await searchParams;
  const tabParam = pick(params.tab);
  const tab: Tab = TABS.some((t) => t.id === tabParam) ? (tabParam as Tab) : "questions";
  const highlight = pick(params.question) ?? null;
  // A link from a "new question" email opens the full list, so the question is on it.
  const filter = pick(params.show) === "all" || highlight ? "all" : "open";

  const [hotels, waiting] = await Promise.all([listHotels(), openQuestionCount()]);
  const hotelNames = Object.fromEntries(hotels.map((h) => [h.id, h.name]));

  return (
    <div className="flex w-full flex-col gap-6">
      <PageHeader
        icon={MessageCircleQuestion}
        title="Supplier help"
        subtitle="Questions suppliers ask in the help chat, the FAQ the AI answers from, and its limits and spend."
        back={{ href: "/superadmin/partners/invitations", label: "Back to invitations" }}
      />
      <nav aria-label="Supplier help sections" className="flex flex-wrap gap-2">
        {TABS.map((t) => (
          <Link
            key={t.id}
            href={`?tab=${t.id}`}
            aria-current={tab === t.id ? "page" : undefined}
            className={tab === t.id ? "sa-btn-primary" : "sa-btn-secondary"}
          >
            {t.label}
            {t.id === "questions" && waiting > 0 && ` (${String(waiting)} waiting)`}
          </Link>
        ))}
      </nav>

      {tab === "questions" && (
        <QuestionsView questions={await listQuestions(filter)} filter={filter} hotelNames={hotelNames} highlight={highlight} />
      )}
      {tab === "faq" && <FaqView entries={await listFaq()} suggestions={await faqSuggestions()} hotels={hotels} />}
      {tab === "settings" && (
        <SettingsView
          settings={await readSettings()}
          spend={await spendThisMonth()}
          hotels={hotels}
          aiConfigured={helpExecutor() !== null}
        />
      )}
    </div>
  );
}
