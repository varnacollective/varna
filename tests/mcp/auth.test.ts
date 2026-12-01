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

let appMetadata: Record<string, unknown> | null = { role: "superadmin", client_id: "superadmin" };
vi.mock("@/utils/supabase/admin", () => ({
  createAdminClient: () => ({
    auth: {
      admin: {
        getUserById: () =>
          Promise.resolve(
            appMetadata ? { data: { user: { app_metadata: appMetadata } }, error: null } : { data: { user: null }, error: new Error("User not found") },
          ),
      },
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
};

beforeEach(() => {
  claims = null;
  appMetadata = { role: "superadmin", client_id: "superadmin" };
});

describe("connector sign-in", () => {
  it("reads the bearer token", () => {
    expect(bearerToken(new Request("https://x", { headers: { Authorization: "Bearer abc.def" } }))).toBe("abc.def");
    expect(bearerToken(new Request("https://x"))).toBeNull();
    expect(bearerToken(new Request("https://x", { headers: { Authorization: "Basic abc" } }))).toBeNull();
  });

  it("lets a superadmin in through an OAuth token", async () => {
    claims = superadmin;
    expect(await callerFrom("h.p.s")).toEqual({ caller: { userId: "superadmin", clientId: "claude-client", token: "h.p.s", expiresAt: 2_000_000_000 } });
  });

  it("reads the role from the account, not the token", async () => {
    claims = { ...superadmin, app_metadata: { role: "client", client_id: "CLT-001" } };
    expect(await callerFrom("h.p.s")).toMatchObject({ caller: { userId: "superadmin" } });
  });

  it.each([
    ["an invalid token", null, "invalid_token"],
    ["a normal session token (no OAuth client)", { ...superadmin, client_id: undefined }, "not_oauth"],
  ])("refuses %s", async (_, value, reason) => {
    claims = value;
    expect(await callerFrom("h.p.s")).toMatchObject({ refused: reason });
  });

  it("refuses hotel accounts and unknown users", async () => {
    claims = superadmin;
    appMetadata = { role: "client", client_id: "CLT-001" };
    expect(await callerFrom("h.p.s")).toMatchObject({ refused: "not_superadmin" });
    appMetadata = null;
    expect(await callerFrom("h.p.s")).toMatchObject({ refused: "no_account" });
  });

  it("checks a token that isn't a JWT with Supabase's userinfo", async () => {
    const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(Response.json({ sub: "user-1" }));
    expect(await callerFrom("opaque")).toMatchObject({ caller: { userId: "superadmin" } });
    expect(fetch.mock.calls[0]?.[0]).toBe("https://project.supabase.example/auth/v1/oauth/userinfo");
    fetch.mockResolvedValueOnce(new Response(null, { status: 401 }));
    expect(await callerFrom("opaque")).toMatchObject({ refused: "invalid_token", detail: "userinfo 401 (token: 1 parts, 6 chars)" });
    fetch.mockRestore();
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
