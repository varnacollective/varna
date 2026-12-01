"use server";

import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { createClient } from "@/utils/supabase/server";

/** Approve or deny claude.ai's request to connect, then send the browser back to it. */
export async function decide(form: FormData): Promise<void> {
  const id = form.get("authorization_id");
  const approve = form.get("decision") === "approve";
  if (typeof id !== "string" || !id) throw new Error("The request is missing its id. Start connecting again from claude.ai.");
  const session = await getSession();
  const supabase = await createClient();
  // Only superadmins may connect; anyone else can only say no.
  const { data, error } =
    approve && session?.role === "superadmin"
      ? await supabase.auth.oauth.approveAuthorization(id, { skipBrowserRedirect: true })
      : await supabase.auth.oauth.denyAuthorization(id, { skipBrowserRedirect: true });
  if (error) throw new Error(error.message);
  redirect(data.redirect_url);
}
