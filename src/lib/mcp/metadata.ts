import "server-only";
import { authorizationServer } from "./auth";

/** Where the connector lives, and its OAuth details (RFC 9728), for claude.ai to discover. */

export const MCP_PATH = "/api/mcp";

export const metadataUrl = (origin: string) => `${origin}/.well-known/oauth-protected-resource${MCP_PATH}`;

export function protectedResource(origin: string) {
  return {
    resource: origin + MCP_PATH,
    resource_name: "Varna",
    authorization_servers: [authorizationServer()],
    bearer_methods_supported: ["header"],
    scopes_supported: ["openid", "email", "profile"],
  };
}

/** A 401 that tells claude.ai where to sign in. */
export function signInRequired(origin: string, error?: "invalid_token"): Response {
  const challenge = [`Bearer resource_metadata="${metadataUrl(origin)}"`, ...(error ? [`error="${error}"`] : [])].join(", ");
  return Response.json(
    { error: "Sign in to Varna as a superadmin to use this connector." },
    { status: 401, headers: { "WWW-Authenticate": challenge } },
  );
}
