import { beforeEach, describe, expect, it, vi } from "vitest";

/** Who may use the connector: Supabase OAuth tokens of superadmins only. Synthetic data only. */

let claims: Record<string, unknown> | null = null;
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    auth: {
      getClaims: () => Promise.resolve(claims ? { data: { claims }, error: null } : { data: null, error: new Error("bad token") }),
    },
  }),
}));

vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.example/");
vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "publishable");

const { bearerToken, callerFrom, authorizationServer } = await import("@/lib/mcp/auth");
const { protectedResource, signInRequired } = await import("@/lib/mcp/metadata");

const superadmin = {
  sub: "user-1",
  aud: "authenticated",
  exp: 2_000_000_000,
  client_id: "claude-client",
  app_metadata: { role: "superadmin", client_id: "superadmin" },
};

beforeEach(() => {
  claims = null;
});

describe("connector sign-in", () => {
  it("reads the bearer token", () => {
    expect(bearerToken(new Request("https://x", { headers: { Authorization: "Bearer abc.def" } }))).toBe("abc.def");
    expect(bearerToken(new Request("https://x"))).toBeNull();
    expect(bearerToken(new Request("https://x", { headers: { Authorization: "Basic abc" } }))).toBeNull();
  });

  it("lets a superadmin in through an OAuth token", async () => {
    claims = superadmin;
    expect(await callerFrom("t")).toEqual({ userId: "superadmin", clientId: "claude-client", token: "t", expiresAt: 2_000_000_000 });
  });

  it.each([
    ["an invalid token", null],
    ["a hotel account", { ...superadmin, app_metadata: { role: "client", client_id: "CLT-001" } }],
    ["a normal session token (no OAuth client)", { ...superadmin, client_id: undefined }],
    ["another audience", { ...superadmin, aud: "other" }],
  ])("refuses %s", async (_, value) => {
    claims = value;
    expect(await callerFrom("t")).toBeNull();
  });

  it("points claude.ai at Supabase Auth", async () => {
    expect(authorizationServer()).toBe("https://project.supabase.example/auth/v1");
    expect(protectedResource("https://varna.example")).toMatchObject({
      resource: "https://varna.example/api/mcp",
      authorization_servers: ["https://project.supabase.example/auth/v1"],
    });
    const response = signInRequired("https://varna.example", "invalid_token");
    expect(response.status).toBe(401);
    expect(response.headers.get("WWW-Authenticate")).toBe(
      'Bearer resource_metadata="https://varna.example/.well-known/oauth-protected-resource/api/mcp", error="invalid_token"',
    );
    await response.json();
  });
});
