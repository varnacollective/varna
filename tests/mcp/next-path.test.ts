import { describe, expect, it } from "vitest";
import { safeNextPath } from "@/lib/auth/next-path";

describe("where to go after signing in", () => {
  it("accepts the consent page with its query", () => {
    expect(safeNextPath("/oauth/consent?authorization_id=abc")).toBe("/oauth/consent?authorization_id=abc");
  });
  it.each([null, "", "https://evil.example/oauth/consent", "//evil.example/oauth/consent", "/\\evil.example", "/superadmin", "oauth/consent"])(
    "refuses %s",
    (value) => {
      expect(safeNextPath(value)).toBeNull();
    },
  );
});
