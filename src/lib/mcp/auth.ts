import "server-only";
import { createClient } from "@supabase/supabase-js";
import { sessionFromClaims } from "@/lib/auth/claims";

/**
 * Who is calling the connector. claude.ai signs the user in through Supabase
 * Auth's OAuth server and sends the access token it got; it is verified like
 * any session token, and only superadmins get in.
 */

export interface Caller {
  userId: string;
  /** The OAuth client (claude.ai) the token was issued to. */
  clientId: string;
  token: string;
  expiresAt: number;
}

function supabaseUrl(): string {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url) throw new Error("NEXT_PUBLIC_SUPABASE_URL is not set.");
  return url.replace(/\/+$/, "");
}

/** The authorization server claude.ai is sent to (Supabase Auth). */
export const authorizationServer = () => `${supabaseUrl()}/auth/v1`;

export function bearerToken(request: Request): string | null {
  const header = request.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(\S+)$/i.exec(header);
  return match?.[1] ?? null;
}

export async function callerFrom(token: string): Promise<Caller | null> {
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!key) throw new Error("The Supabase publishable key is not set.");
  const supabase = createClient(supabaseUrl(), key, { auth: { persistSession: false, autoRefreshToken: false } });
  // Checks the signature and expiry (locally with asymmetric keys, otherwise with Supabase).
  const { data, error } = await supabase.auth.getClaims(token);
  if (error || !data) return null;
  const claims = data.claims as Record<string, unknown>;
  // Only tokens issued to an OAuth client (the connector), for signed-in users.
  if (claims.aud !== "authenticated" || typeof claims.client_id !== "string" || typeof claims.exp !== "number") return null;
  const session = sessionFromClaims(claims);
  if (session?.role !== "superadmin") return null;
  return { userId: session.userId, clientId: claims.client_id, token, expiresAt: claims.exp };
}
