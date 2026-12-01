import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { createClient } from "@/utils/supabase/server";
import { decide } from "./actions";
import "../../superadmin/sa-styles.css";

export const metadata = { title: "Connect to Varna" };

/**
 * Supabase Auth sends claude.ai's sign-in here (the OAuth consent step). A
 * signed-in superadmin approves or denies; anyone else is refused.
 */
export default async function ConsentPage({ searchParams }: PageProps<"/oauth/consent">) {
  const params = await searchParams;
  const id = typeof params.authorization_id === "string" ? params.authorization_id : null;
  if (!id) return <Frame title="Nothing to approve">This link is incomplete. Start connecting again from claude.ai.</Frame>;

  const session = await getSession();
  if (!session) redirect(`/?next=${encodeURIComponent(`/oauth/consent?authorization_id=${id}`)}`);

  const supabase = await createClient();
  const { data, error } = await supabase.auth.oauth.getAuthorizationDetails(id);
  if (error) return <Frame title="This request has expired">Start connecting again from claude.ai.</Frame>;
  // Approved before: straight back.
  if (!("authorization_id" in data)) redirect(data.redirect_url);

  const superadmin = session.role === "superadmin";
  return (
    <Frame title={`Connect ${data.client.name || "an app"} to Varna?`}>
      {superadmin ? (
        <>
          <p>
            It will be able to see and change supplier lists, hotels and suppliers as you ({data.user.email}). Every change can be
            undone, and invitation emails are only sent after you confirm them on the dashboard.
          </p>
          <p className="mt-2 text-[var(--sa-caption)]">Only approve if you just started this from claude.ai.</p>
        </>
      ) : (
        <p>Only Varna superadmins can connect apps.</p>
      )}
      <form action={decide} className="mt-6 flex flex-wrap justify-end gap-3">
        <input type="hidden" name="authorization_id" value={data.authorization_id} />
        <button type="submit" name="decision" value="deny" className="sa-btn-secondary cursor-pointer">
          {superadmin ? "Deny" : "Back"}
        </button>
        {superadmin && (
          <button type="submit" name="decision" value="approve" className="sa-btn-primary cursor-pointer">
            Approve
          </button>
        )}
      </form>
    </Frame>
  );
}

function Frame({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="sa-root flex min-h-screen items-center justify-center bg-[var(--sa-canvas)] px-4 py-10">
      <section className="sa-card w-full max-w-md p-6 text-[14px] leading-relaxed text-[var(--sa-ink-2)]">
        <h1 className="mb-3 text-[18px] font-semibold text-[var(--sa-ink)]">{title}</h1>
        {children}
      </section>
    </main>
  );
}
