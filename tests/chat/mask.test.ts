import { describe, expect, it } from "vitest";
import { maskContacts } from "@/lib/chat/mask";

describe("maskContacts", () => {
  it("hides emails and phone numbers in log text", () => {
    expect(maskContacts("failed for asha.rao@example.com and +91 98765 43210 today")).toBe(
      "failed for a***@example.com and +9************* today",
    );
  });
  it("leaves short numbers alone", () => {
    expect(maskContacts("3 of 120 sent")).toBe("3 of 120 sent");
  });
});
