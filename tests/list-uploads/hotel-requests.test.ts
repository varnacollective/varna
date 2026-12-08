import { describe, expect, it } from "vitest";
import {
  hashRequestToken,
  hotelRequestEmail,
  isRequestToken,
  newRequestToken,
  requestUrl,
  teamReturnedEmail,
} from "@/lib/list-uploads/hotel-requests";

describe("hotel request link", () => {
  it("makes a fresh token each time, stored only as its hash", () => {
    const a = newRequestToken();
    const b = newRequestToken();
    expect(a.token).not.toBe(b.token);
    expect(isRequestToken(a.token)).toBe(true);
    expect(a.hash).toBe(hashRequestToken(a.token));
    expect(a.hash).not.toContain(a.token);
    expect(a.hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("refuses anything that isn't one of our tokens", () => {
    expect(isRequestToken("")).toBe(false);
    expect(isRequestToken("short")).toBe(false);
    expect(isRequestToken(`${"a".repeat(42)}/`)).toBe(false);
    expect(isRequestToken("a".repeat(44))).toBe(false);
  });

  it("builds the link without a double slash", () => {
    expect(requestUrl("https://example.com/", "abc")).toBe("https://example.com/hotel-emails/abc");
  });
});

describe("email to the hotel", () => {
  const base = { hotelName: "Hotel <Sun>", contactName: "Asha", missing: 3, url: "https://example.com/hotel-emails/t", expiresAt: new Date("2027-01-07T10:00:00Z") };

  it("says how many suppliers, the link and until when it works", () => {
    const email = hotelRequestEmail(base);
    expect(email.subject).toBe("Missing supplier emails for Hotel <Sun>");
    expect(email.text).toContain("Hello Asha,");
    expect(email.text).toContain("3 suppliers in your list have no email");
    expect(email.text).toContain("https://example.com/hotel-emails/t");
    expect(email.text).toContain("7 January 2027");
    expect(email.html).toContain("https://example.com/hotel-emails/t");
  });

  it("escapes the hotel's name in the HTML", () => {
    const { html } = hotelRequestEmail(base);
    expect(html).toContain("Hotel &lt;Sun&gt;");
    expect(html).not.toContain("Hotel <Sun>");
  });

  it("uses the singular for one supplier and a plain greeting without a name", () => {
    const email = hotelRequestEmail({ ...base, contactName: "  ", missing: 1 });
    expect(email.text).toContain("Hello,");
    expect(email.text).toContain("1 supplier in your list has no email");
  });
});

describe("email to the team", () => {
  it("gives the counts and the dashboard link", () => {
    const email = teamReturnedEmail({ hotelName: "Hotel A", updated: 5, skipped: 1, url: "https://example.com/x" });
    expect(email.subject).toBe("Hotel A sent back the missing emails");
    expect(email.text).toContain("5 emails added, 1 row skipped");
    expect(email.html).toContain("https://example.com/x");
  });

  it("leaves out skipped rows when there are none", () => {
    expect(teamReturnedEmail({ hotelName: "H", updated: 1, skipped: 0, url: "u" }).text).toContain("1 email added.");
  });
});

describe("hotel sign-in code email", () => {
  it("names the missing-emails page, while suppliers keep the assessment page", async () => {
    const { codeEmail } = await import("@/lib/supplier-login/login");
    expect(codeEmail("123456", 10, "the missing supplier emails page").text).toContain("Enter it on the missing supplier emails page");
    expect(codeEmail("123456", 10).text).toContain("Enter it on the assessment page");
  });

  it("tells the hotel it signs in with a code", () => {
    const email = hotelRequestEmail({ hotelName: "H", contactName: null, missing: 2, url: "https://example.com/x", expiresAt: new Date() });
    expect(email.text).toContain("sign in with the code we email you");
  });
});
