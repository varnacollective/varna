import { describe, expect, it } from "vitest";
import { renderInvitationEmail } from "@/lib/email/invitation-template";

const base = {
  contact_person: "Asha",
  enterprise_name: "Example Weavers",
  invitation_url: "https://app.example.com/invitation/example-weavers-abc",
  expires_at: "2027-01-09T00:00:00Z",
};

describe("invitation email", () => {
  it("comes on behalf of the hotel, never 'Varna invites you'", () => {
    const email = renderInvitationEmail({ ...base, client_name: "Example Hotel" });
    expect(email.subject).toBe("Example Hotel has asked Example Weavers for a sustainability assessment");
    expect(email.html).toContain("On behalf of Example Hotel");
    expect(email.text).toContain("Example Hotel works with Varna Collective");
    expect(`${email.html} ${email.text}`).not.toMatch(/Varna invites/i);
  });

  it("works without a hotel", () => {
    const email = renderInvitationEmail({ ...base, client_name: null });
    expect(email.subject).toBe("Sustainability assessment for Example Weavers");
    expect(email.html).not.toContain("On behalf of");
  });

  it("uses text for the logo, so it shows at once and in dark mode", () => {
    const email = renderInvitationEmail(base);
    expect(email.html).not.toContain("<img");
    expect(email.html).toContain("Varna Collective</div>");
  });

  it("explains the sign-in code and doesn't suggest forwarding", () => {
    const email = renderInvitationEmail(base);
    expect(email.text).toContain("6-digit sign-in code");
    expect(`${email.html} ${email.text}`).not.toMatch(/forward/i);
    expect(`${email.html} ${email.text}`).not.toMatch(/anyone on your team/i);
  });

  it("has the button, the link, the expiry date and the documents list", () => {
    const email = renderInvitationEmail(base);
    expect(email.html).toContain('href="https://app.example.com/invitation/example-weavers-abc"');
    expect(email.html).toContain("v:roundrect");
    expect(email.text).toContain("before 9 January 2027");
    expect(email.text).toContain("Keep these handy");
    expect(email.text).toContain("GST and Udyam certificates");
  });

  it("escapes names and notes", () => {
    const email = renderInvitationEmail({ ...base, enterprise_name: "<b>X</b>", personal_note: "<script>x</script>" });
    expect(email.html).not.toContain("<script>");
    expect(email.html).not.toContain("<b>X</b>");
    expect(email.html).toContain("&lt;script&gt;");
  });

  it("existing-supplier version: offers to copy their latest answers, never names the other hotel", () => {
    const email = renderInvitationEmail({ ...base, client_name: "Example Hotel B", returning: { submittedAt: "2026-11-12T10:00:00Z" } });
    expect(email.subject).toBe("Example Hotel B has asked Example Weavers for a sustainability assessment");
    for (const body of [email.html, email.text]) {
      expect(body).toContain("already completed a Varna assessment (last submitted on 12 November 2026)");
      expect(body).toContain("copy your answers and documents from your most recent assessment");
      expect(body).toContain("Your earlier assessment stays as it is");
      expect(body).toContain("Open your assessment");
      expect(body).not.toContain("Keep these handy");
    }
    expect(email.text).toContain("please submit before 9 January 2027");
  });

  it("new suppliers get the normal invite", () => {
    const email = renderInvitationEmail({ ...base, returning: null });
    expect(email.text).toContain("Begin your assessment");
    expect(email.text).not.toContain("already completed");
  });
});
