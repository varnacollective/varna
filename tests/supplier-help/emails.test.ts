import { describe, expect, it } from "vitest";
import { escapeHtml, supplierReplyEmail, teamQuestionEmail } from "@/lib/supplier-help/emails";

describe("help chat emails", () => {
  it("escapes supplier text in the team email", () => {
    const email = teamQuestionEmail({
      enterpriseName: "Example <b>Weavers</b>",
      hotelName: "Example Hotel",
      question: '<script>alert("x")</script>',
      reason: "not_in_faq",
      answerUrl: "https://app.example.com/superadmin/partners/help?question=abc",
    });
    expect(email.html).not.toContain("<script>");
    expect(email.html).toContain("&lt;script&gt;");
    expect(email.html).not.toContain("<b>Weavers");
    expect(email.text).toContain("The FAQ doesn't cover it.");
    expect(email.html).toContain("question=abc");
  });

  it("puts the question, reply and link in the supplier email", () => {
    const email = supplierReplyEmail({
      contactName: "Asha",
      question: "Can I upload later?",
      reply: "Yes, until the link expires.\n\nThanks!",
      invitationUrl: "https://app.example.com/invitation/x",
    });
    expect(email.text).toContain("Hello Asha,");
    expect(email.text).toContain("Can I upload later?");
    expect(email.html).toContain("<p>Thanks!</p>");
    expect(email.html).toContain('href="https://app.example.com/invitation/x"');
  });

  it("escapes every special character", () => {
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe("&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;");
  });
});
