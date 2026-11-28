import "server-only";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { clientTarget, type ClientTarget, type SessionPayload } from "./claims";

/** Whether a hotel belongs to the signed-in group (row level security also applies). */
async function hotelInGroup(session: SessionPayload, clientId: string): Promise<boolean> {
  if (!session.parentGroup) return false;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("client_master")
    .select("client_id")
    .eq("client_id", clientId)
    .eq("parent_group", session.parentGroup)
    .maybeSingle<{ client_id: string }>();
  return !error && data !== null;
}

/** The hotel this user may see for the URL's `clientId`. */
export function targetFor(session: SessionPayload, requested: string | null | undefined): Promise<ClientTarget> {
  return clientTarget(session, requested, (clientId) => hotelInGroup(session, clientId));
}

/** For pages: the allowed hotel id, or a redirect / 404. */
export async function allowedClientId(session: SessionPayload, requested: string | null | undefined): Promise<string> {
  const target = await targetFor(session, requested);
  if (target.type === "redirect") redirect(target.to);
  if (target.type === "not-found") notFound();
  return target.clientId;
}
