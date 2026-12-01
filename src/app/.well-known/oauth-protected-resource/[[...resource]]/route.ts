import { protectedResource } from "@/lib/mcp/metadata";

/** OAuth details of the claude.ai connector (at /api/mcp), for discovery. */
export function GET(request: Request) {
  return Response.json(protectedResource(new URL(request.url).origin), {
    headers: { "Access-Control-Allow-Origin": "*", "Cache-Control": "public, max-age=3600" },
  });
}
