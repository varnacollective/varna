import "server-only";
import { cookies } from "next/headers";
import { checkSession, type LoginInvitation } from "@/lib/supplier-login/login";
import { HOTEL_TABLES, SupabaseLoginStore } from "@/lib/supplier-login/supabase-store";
import { createAdminClient } from "@/utils/supabase/admin";
import { requestForToken, type OpenRequest } from "./hotel-request-service";

/**
 * Sign-in for the hotel's missing-emails link: the same emailed 6-digit code
 * and limits as supplier login, with its own tables, sent only to the address
 * the link went to. One cookie per request.
 */

export function hotelLoginStore(): SupabaseLoginStore {
  return new SupabaseLoginStore(createAdminClient(), HOTEL_TABLES);
}

export function asLogin(request: OpenRequest): LoginInvitation {
  return { id: request.id, contactEmail: request.sentTo, expiresAt: new Date(request.expiresAt) };
}

function cookieName(requestId: string): string {
  return `varna_hotel_${requestId.replace(/[^a-zA-Z0-9]/g, "")}`;
}

export async function setHotelSessionCookie(requestId: string, token: string, expiresAt: Date): Promise<void> {
  (await cookies()).set(cookieName(requestId), token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

export async function isHotelSignedIn(request: OpenRequest): Promise<boolean> {
  const token = (await cookies()).get(cookieName(request.id))?.value;
  return checkSession(hotelLoginStore(), asLogin(request), token, new Date());
}

const EXPIRED = "This link has expired or isn't valid. Ask Varna for a new one.";

/** For the hotel's APIs: the request when this browser is signed in for it, otherwise the error response. */
export async function requireHotel(token: string): Promise<{ ok: true; request: OpenRequest } | { ok: false; response: Response }> {
  const request = await requestForToken(token);
  if (!request) return { ok: false, response: Response.json({ error: EXPIRED }, { status: 404 }) };
  if (!(await isHotelSignedIn(request))) {
    return { ok: false, response: Response.json({ error: "Please sign in with the code we email you." }, { status: 401 }) };
  }
  return { ok: true, request };
}
