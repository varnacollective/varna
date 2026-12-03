import { describe, expect, it } from "vitest";
import { emailKey, exactPattern, nameKey } from "@/lib/existing-suppliers/names";

// Synthetic data only.

describe("nameKey", () => {
  it.each([
    ["Example Handloom Pvt. Ltd.", "example handloom"],
    ["M/s Example Handloom Private Limited", "example handloom"],
    ["EXAMPLE  HANDLOOM LLP", "example handloom"],
    ["Rao & Sons", "rao and sons"],
    ["The Example Co.", "example"],
  ])("%s → %s", (name, key) => {
    expect(nameKey(name)).toBe(key);
  });

  it("keeps different names different", () => {
    expect(nameKey("Example Handloom")).not.toBe(nameKey("Example Handlooms Weaving"));
  });

  it("is empty for no name", () => {
    expect(nameKey(null)).toBe("");
    expect(nameKey("Pvt Ltd")).toBe("");
  });
});

describe("email helpers", () => {
  it("compares emails trimmed and lower-case", () => {
    expect(emailKey("  Asha@Example.COM ")).toBe("asha@example.com");
  });

  it("escapes ilike wildcards so an underscore matches only itself", () => {
    expect(exactPattern("a_b%c\\d@example.com")).toBe("a\\_b\\%c\\\\d@example.com");
  });
});
