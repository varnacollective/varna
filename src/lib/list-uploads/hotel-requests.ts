import { createHash, randomBytes } from "node:crypto";
import { bullets, button, emailDocument, escapeHtml, paragraph } from "@/lib/email/layout";

/**
 * Asking a hotel for its suppliers' missing emails: the link's token, and the
 * two emails (the request to the hotel, the "sent back" note to the team).
 * No database here, so it is tested directly.
 */

/** How long the hotel's link works. */
export const REQUEST_DAYS = 30;

/** A new link token (shown once, in the email) and the hash we store. */
export function newRequestToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, hash: hashRequestToken(token) };
}

export function hashRequestToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** A token as we make them: 43 base64url characters. Anything else is refused before the database. */
export function isRequestToken(value: string): boolean {
  return /^[A-Za-z0-9_-]{43}$/.test(value);
}

export function requestUrl(siteUrl: string, token: string): string {
  return `${siteUrl.replace(/\/+$/, "")}/hotel-emails/${token}`;
}

export interface Email {
  subject: string;
  html: string;
  text: string;
}

function longDate(date: Date): string {
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });
}

/** To the hotel's contact: the link to download, fill in and upload the Excel. */
export function hotelRequestEmail(input: { hotelName: string; contactName: string | null; missing: number; url: string; expiresAt: Date }): Email {
  const hotel = input.hotelName.trim();
  const greeting = input.contactName?.trim() ? `Hello ${input.contactName.trim()},` : "Hello,";
  const suppliers = input.missing === 1 ? "1 supplier" : `${String(input.missing)} suppliers`;
  const subject = `Missing supplier emails for ${hotel}`.slice(0, 150);
  const steps = [
    "Open the link and sign in with the code we email you.",
    "Download the Excel.",
    'Fill in the "Email (please fill in)" column.',
    "Upload the file on the same page.",
  ];
  const until = longDate(input.expiresAt);
  const text = [
    greeting,
    `We are inviting ${hotel}'s suppliers to the Varna sustainability assessment. ${suppliers} in your list ${input.missing === 1 ? "has" : "have"} no email, so we can't invite them yet.`,
    steps.map((s, i) => `${String(i + 1)}. ${s}`).join("\n"),
    `Add the missing emails: ${input.url}`,
    `The link works until ${until}.`,
    "Varna Collective",
  ].join("\n\n");
  const body = [
    paragraph(escapeHtml(greeting)),
    paragraph(
      `We are inviting ${escapeHtml(hotel)}'s suppliers to the Varna sustainability assessment. <strong>${escapeHtml(suppliers)}</strong> in your list ${input.missing === 1 ? "has" : "have"} no email, so we can't invite them yet.`,
    ),
    bullets(steps),
    button(input.url, "Add the missing emails"),
    paragraph(`The link works until ${escapeHtml(until)}.`),
  ].join("\n");
  const html = emailDocument({
    subject,
    preheader: `${suppliers} need an email before they can be invited.`,
    hotel: null,
    body,
    url: input.url,
    reason: `you are the contact for ${hotel} at Varna Collective.`,
  });
  return { subject, html, text };
}

/** To the team: the hotel sent the Excel back. */
export function teamReturnedEmail(input: { hotelName: string; updated: number; skipped: number; url: string }): Email {
  const hotel = input.hotelName.trim();
  const subject = `${hotel} sent back the missing emails`.slice(0, 150);
  const added = `${String(input.updated)} email${input.updated === 1 ? "" : "s"} added`;
  const skipped = input.skipped > 0 ? `, ${String(input.skipped)} row${input.skipped === 1 ? "" : "s"} skipped` : "";
  const summary = `${hotel} uploaded the missing-emails Excel: ${added}${skipped}.`;
  const next = "Check them on the dashboard, then send the invitations.";
  const text = [summary, next, input.url].join("\n\n");
  const html = `<p>${escapeHtml(summary)}</p>
<p>${escapeHtml(next)}</p>
<p><a href="${escapeHtml(input.url)}">Open ${escapeHtml(hotel)} on the dashboard</a></p>`;
  return { subject, html, text };
}
