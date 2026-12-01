import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { bearerToken, callerFrom } from "@/lib/mcp/auth";
import { signInRequired } from "@/lib/mcp/metadata";
import { connectorServer } from "@/lib/mcp/server";

/**
 * The claude.ai connector (MCP over streamable HTTP, stateless). Every
 * request carries a Supabase OAuth access token; only superadmins get in.
 */

// Room for the work some tools start after answering (reading a list, compare).
export const maxDuration = 300;

async function handle(request: Request): Promise<Response> {
  const origin = new URL(request.url).origin;
  const token = bearerToken(request);
  if (!token) {
    // A header that isn't "Bearer <token>" is logged; no header is just the first step of signing in.
    if (request.headers.has("authorization")) console.warn("[mcp] no bearer token", { agent: request.headers.get("user-agent") });
    return signInRequired(origin);
  }
  const checked = await callerFrom(token);
  if (!("caller" in checked)) {
    console.warn("[mcp] token refused", {
      reason: checked.refused,
      detail: checked.detail ?? null,
      method: request.method,
      agent: request.headers.get("user-agent"),
    });
    return signInRequired(origin, "invalid_token");
  }
  const { caller } = checked;

  const server = connectorServer(caller.userId, origin);
  const transport = new WebStandardStreamableHTTPServerTransport({ enableJsonResponse: true });
  await server.connect(transport);
  return transport.handleRequest(request, {
    authInfo: { token: caller.token, clientId: caller.clientId, scopes: [], expiresAt: caller.expiresAt },
  });
}

export { handle as GET, handle as POST, handle as DELETE };
