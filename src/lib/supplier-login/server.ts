/**
 * Supplier login in Next.js: finds the invitation for a link, reads and sets
 * the session cookie, and guards the supplier APIs.
 */
import "server-only";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { createAdminClient } from "@/utils/supabase/admin";
import { checkSession, endSession, type LoginInvitation } from "./login";
import { SupabaseLoginStore } from "./supabase-store";

const InvitationRow = z.object({
  id: z.string(),
  status: z.string(),
  contact_email: z.string(),
  expires_at: z.string().nullable(),
  client_id: z.string().nullable(),
  enterprise_name: z.string(),
});

export interface LinkInvitation extends LoginInvitation {
  status: string;
  /** Hotel code, or null for "Varna Collective". */
  clientId: string | null;
  enterpriseName: string;
}

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function loginStore(): SupabaseLoginStore {
  return new SupabaseLoginStore(createAdminClient());
}

/** The invitation a link points to, or null. */
export async function invitationForSlug(slug: string): Promise<LinkInvitation | null> {
  if (!SLUG_PATTERN.test(slug) || slug.length > 120) return null;
  const { data, error } = await createAdminClient()
    .from("partner_invitations")
    .select("id, status, contact_email, expires_at, client_id, enterprise_name")
    .eq("slug", slug)
    .maybeSingle<unknown>();
  if (error || !data) return null;
  const row = InvitationRow.parse(data);
  return {
    id: row.id,
    status: row.status,
    contactEmail: row.contact_email,
    expiresAt: row.expires_at ? new Date(row.expires_at) : null,
    clientId: row.client_id,
    enterpriseName: row.enterprise_name,
  };
}

/** One cookie per invitation, so a supplier invited by two hotels can use both. */
function cookieName(invitationId: string): string {
  return `varna_supplier_${invitationId.replace(/[^a-zA-Z0-9]/g, "")}`;
}

export async function setSessionCookie(invitationId: string, token: string, expiresAt: Date): Promise<void> {
  (await cookies()).set(cookieName(invitationId), token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

/** Signs this browser out: the session is deleted on the server and the cookie removed. */
export async function signOut(invitation: LoginInvitation): Promise<void> {
  const store = await cookies();
  const name = cookieName(invitation.id);
  await endSession(loginStore(), invitation.id, store.get(name)?.value);
  store.delete(name);
}

/** Whether this browser has signed in for the invitation. */
export async function isSignedIn(invitation: LoginInvitation): Promise<boolean> {
  const token = (await cookies()).get(cookieName(invitation.id))?.value;
  return checkSession(loginStore(), invitation, token, new Date());
}

/**
 * For the supplier APIs: the invitation when this browser is signed in for
 * it, otherwise the error response to return.
 */
export async function requireSupplier(
  slug: string,
): Promise<{ ok: true; invitation: LinkInvitation } | { ok: false; response: NextResponse }> {
  const invitation = await invitationForSlug(slug);
  if (!invitation) {
    return { ok: false, response: NextResponse.json({ error: "Invitation not found" }, { status: 404 }) };
  }
  if (!(await isSignedIn(invitation))) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Please sign in with the code we email you." }, { status: 401 }),
    };
  }
  return { ok: true, invitation };
}
