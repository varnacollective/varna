import "server-only";
import { createClient } from "@supabase/supabase-js";
import { sessionFromClaims } from "@/lib/auth/claims";
import { createAdminClient } from "@/utils/supabase/admin";

/**
 * Who is calling the connector. claude.ai signs the user in through Supabase
 * Auth's OAuth server and sends the access token it got. The token's
 * signature is checked with Supabase; the user's role is then read from
 * their account (not from the token), and only superadmins get in.
 */

export interface Caller {
  userId: string;
  /** The OAuth client (claude.ai) the token was issued to. */
  clientId: string;
  token: string;
  expiresAt: number;
}

/** Why a token was refused (logged; never holds personal details). */
export type Refusal = "invalid_token" | "not_oauth" | "no_account" | "not_superadmin";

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

export async function callerFrom(token: string): Promise<{ caller: Caller } | { refused: Refusal; detail?: string }> {
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!key) throw new Error("The Supabase publishable key is not set.");
  const supabase = createClient(supabaseUrl(), key, { auth: { persistSession: false, autoRefreshToken: false } });
  // Checks the signature and expiry (locally with asymmetric keys, otherwise with Supabase).
  const { data, error } = await supabase.auth.getClaims(token);
  if (error || !data) return { refused: "invalid_token", ...(error ? { detail: error.message } : {}) };
  const claims = data.claims as Record<string, unknown>;
  const { sub, client_id: clientId, exp } = claims;
  // Only tokens issued to an OAuth client (the connector).
  if (typeof clientId !== "string" || typeof sub !== "string" || typeof exp !== "number") {
    return { refused: "not_oauth", detail: `claims: ${Object.keys(claims).sort().join(",")}` };
  }
  const { data: account, error: accountError } = await createAdminClient().auth.admin.getUserById(sub);
  if (accountError) return { refused: "no_account", detail: accountError.message };
  const session = sessionFromClaims({ sub, app_metadata: account.user.app_metadata });
  if (session?.role !== "superadmin") return { refused: "not_superadmin", detail: `role: ${session?.role ?? "none"}` };
  return { caller: { userId: session.userId, clientId, token, expiresAt: exp } };
}
