import { notFound, redirect } from "next/navigation";
import { Send } from "lucide-react";
import PageHeader from "@/components/ListUpload/PageHeader";
import ConfirmSend from "@/components/Chat/ConfirmSend";
import { superadminId } from "@/lib/list-uploads/auth";
import { getAction, toActionRow } from "@/lib/chat/store";
import { createAdminClient } from "@/utils/supabase/admin";

export const metadata = { title: "Confirm invitations" };

interface Recipient {
  id: string;
  company_name: string | null;
  email: string | null;
}

/**
 * Invitations Claude prepared in claude.ai: the user sees who gets an email
 * and confirms here, on the dashboard, so the send never depends on how a
 * tool is set up in claude.ai.
 */
export default async function ConfirmActionPage({ params }: PageProps<"/superadmin/assistant/actions/[id]">) {
  const userId = await superadminId();
  if (!userId) redirect("/");
  const { id } = await params;
  const action = await getAction(userId, id);
  if (action?.tool !== "send_invitations") notFound();

  const ids = ((action.args as { suppliers?: { supplier_id: string }[] }).suppliers ?? []).map((s) => s.supplier_id);
  const { data } = await createAdminClient()
    .from("list_upload_suppliers")
    .select("id, company_name, email")
    .in("id", ids)
    .order("company_name")
    .overrideTypes<Recipient[], { merge: false }>();
  const recipients = data ?? [];

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <PageHeader
        icon={Send}
        title="Confirm invitations"
        subtitle="Prepared by Claude. Nothing is sent until you press Confirm. Emails can't be called back once sent."
        back={{ href: "/superadmin/partners/invitations", label: "Back to invitations" }}
      />
      <ConfirmSend action={toActionRow(action)} />
      <section className="sa-card p-4" aria-labelledby="recipients">
        <h2 id="recipients" className="mb-3 text-[14px] font-semibold text-[var(--sa-ink)]">
          {recipients.length} supplier{recipients.length === 1 ? "" : "s"}
        </h2>
        <ul className="max-h-[50vh] divide-y divide-[var(--sa-border)] overflow-y-auto text-[13px]">
          {recipients.map((r) => (
            <li key={r.id} className="flex flex-wrap justify-between gap-x-4 gap-y-0.5 py-2">
              <span className="text-[var(--sa-ink)]">{r.company_name ?? "(no name)"}</span>
              <span className="break-all text-[var(--sa-muted)]">{r.email ?? "(no email)"}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
