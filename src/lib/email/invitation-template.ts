/**
 * The invitation email a supplier gets: short, plain, and sent on behalf of
 * the hotel that asked (never "Varna invites you").
 *
 * - The Varna name is text, not an image: it shows at once, in every mail
 *   app, in light and dark mode, even with images blocked.
 * - Table layout with inline styles (max 600px wide) and an Outlook (VML)
 *   button, so it looks the same in Gmail, Outlook and phones.
 * - The supplier signs in with a code sent to this address, so the email
 *   doesn't suggest forwarding the link.
 * - A supplier who has already submitted an assessment gets the
 *   existing-supplier version: they can copy their latest answers and
 *   documents, check them and submit. It never names the other hotel.
 */

export interface InvitationEmailParams {
  contact_person: string;
  enterprise_name: string;
  invitation_url: string;
  /** The hotel that asked for the assessment; null when Varna asks directly. */
  client_name?: string | null;
  personal_note?: string | null;
  expires_at?: string | null;
  validity_days?: number | null;
  /** Set when this email has already submitted an assessment: when the latest was submitted (ISO). */
  returning?: { submittedAt: string } | null;
}

export interface RenderedEmail {
  html: string;
  text: string;
  subject: string;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

/** "9 January 2027", or null when there is no usable date. */
function formatDate(iso: string | undefined): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

const DOCUMENTS = [
  "GST and Udyam certificates",
  "Any environmental, social or craft certificates",
  "ESI document (if you have one)",
  "Ethics or sourcing policy",
  "Photos or videos of how you make your products (optional)",
];

// Colours chosen to read well on white and when mail apps darken the email.
const ACCENT = "#9A4A2E";
const TEXT = "#1C1917";
const MUTED = "#57534E";
const LINE = "#E7E5E4";
const FONT = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

export function renderInvitationEmail(params: InvitationEmailParams): RenderedEmail {
  const { contact_person, enterprise_name, invitation_url, client_name, personal_note, expires_at, validity_days, returning } = params;

  const helpEmail = process.env.VARNA_HELP_EMAIL || "yuvraj@varnacollective.com";
  const hotel = client_name?.trim() || null;
  const name = contact_person.trim();
  const note = personal_note?.trim() || null;

  const expiry = formatDate(
    expires_at ??
      (validity_days && validity_days > 0 ? new Date(Date.now() + validity_days * 86_400_000).toISOString() : undefined),
  );

  const subject = hotel
    ? `${hotel} has asked ${enterprise_name} for a sustainability assessment`
    : `Sustainability assessment for ${enterprise_name}`;
  const before = returning ? formatDate(returning.submittedAt) : null;
  const preheader = returning
    ? "Copy your earlier answers, check them, and submit."
    : "About 20–30 minutes. Save and come back anytime.";

  const ask = hotel
    ? `${hotel} works with Varna Collective to understand the sustainability practices of its suppliers, and has asked ${enterprise_name} to complete a short assessment.`
    : `Varna Collective has asked ${enterprise_name} to complete a short sustainability assessment.`;
  const why =
    "It covers how you work with the environment, your people, your community and your craft. Your answers help us recognise what you already do well, and are shared only for this purpose.";
  const copy = returning
    ? `You've already completed a Varna assessment${before ? ` (last submitted on ${before})` : ""}, so you don't need to start again. When you open the link, you can copy your answers and documents from your most recent assessment into this one, change anything that's out of date, and submit. Your earlier assessment stays as it is. You can also start fresh instead.`
    : null;
  const button = returning ? "Open your assessment" : "Begin your assessment";
  const expect = returning
    ? `<strong>What to expect:</strong> if you copy your answers, checking them takes a few minutes. Your changes save as you go${expiry ? `; please submit before ${escapeHtml(expiry)}` : ""}.`
    : `<strong>What to expect:</strong> about 20–30 minutes. Your answers save as you go, so you can stop and come back anytime${expiry ? ` before ${escapeHtml(expiry)}` : ""}.`;
  const expectText = expect.replace(/<\/?strong>/g, "");
  const signIn = `When you open the link, we'll email a 6-digit sign-in code to this address.`;

  const greeting = name ? `Dear ${name},` : "Hello,";

  const p = (text: string, extra = "") =>
    `<p style="margin:0 0 16px 0;font-family:${FONT};font-size:16px;line-height:26px;color:${TEXT};${extra}">${text}</p>`;

  const html = `<!DOCTYPE html>
<html lang="en" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="x-apple-disable-message-reformatting">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background-color:#F5F5F4;">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;">${escapeHtml(preheader)}</div>
<table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="background-color:#F5F5F4;">
<tr><td align="center" style="padding:24px 12px;">
<table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="max-width:600px;background-color:#FFFFFF;border:1px solid ${LINE};border-radius:12px;">
<tr><td style="padding:24px 28px 0 28px;">
<div style="font-family:Georgia,'Times New Roman',serif;font-size:22px;line-height:28px;font-weight:bold;letter-spacing:0.5px;color:${ACCENT};">Varna Collective</div>
${hotel ? `<div style="font-family:${FONT};font-size:15px;line-height:22px;color:${MUTED};">On behalf of ${escapeHtml(hotel)}</div>` : ""}
</td></tr>
<tr><td style="padding:20px 28px 8px 28px;">
${p(escapeHtml(greeting))}
${p(escapeHtml(ask))}
${p(escapeHtml(copy ?? why))}
${
  note
    ? `<table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="margin:0 0 16px 0;"><tr><td style="border-left:3px solid ${ACCENT};padding:4px 0 4px 14px;font-family:${FONT};font-size:16px;line-height:26px;color:${TEXT};">${escapeHtml(note)}</td></tr></table>`
    : ""
}
<table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="margin:8px 0 20px 0;">
<tr><td align="center">
<!--[if mso]>
<v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word" href="${escapeHtml(invitation_url)}" style="height:48px;v-text-anchor:middle;width:260px;" arcsize="12%" fillcolor="${ACCENT}" stroke="f">
<w:anchorlock/>
<center style="color:#FFFFFF;font-family:Arial,sans-serif;font-size:16px;font-weight:bold;">${button}</center>
</v:roundrect>
<![endif]-->
<!--[if !mso]><!-- -->
<a href="${escapeHtml(invitation_url)}" target="_blank" style="display:inline-block;background-color:${ACCENT};color:#FFFFFF;font-family:${FONT};font-size:16px;font-weight:bold;line-height:48px;text-decoration:none;padding:0 32px;border-radius:6px;">${button}</a>
<!--<![endif]-->
</td></tr>
</table>
${p(escapeHtml(signIn))}
${p(expect)}
${
  returning
    ? ""
    : `${p("<strong>Keep these handy:</strong>", "margin-bottom:8px;")}
<ul style="margin:0 0 16px 0;padding-left:20px;font-family:${FONT};font-size:16px;line-height:26px;color:${TEXT};">
${DOCUMENTS.map((d) => `<li>${escapeHtml(d)}</li>`).join("\n")}
</ul>`
}
${p(`Questions? Use <strong>Need help?</strong> on the assessment page, or email <a href="mailto:${escapeHtml(helpEmail)}" style="color:${ACCENT};">${escapeHtml(helpEmail)}</a>.`)}
</td></tr>
<tr><td style="padding:16px 28px 24px 28px;border-top:1px solid ${LINE};">
<p style="margin:0 0 8px 0;font-family:${FONT};font-size:14px;line-height:22px;color:${MUTED};">If the button doesn't work, copy this link into your browser:<br><a href="${escapeHtml(invitation_url)}" style="color:${ACCENT};word-break:break-all;">${escapeHtml(invitation_url)}</a></p>
<p style="margin:0;font-family:${FONT};font-size:14px;line-height:22px;color:${MUTED};">Varna Collective · Evidence to Impact. You received this because ${hotel ? escapeHtml(hotel) : "Varna Collective"} asked for an assessment from ${escapeHtml(enterprise_name)}.</p>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;

  const text = [
    greeting,
    ask,
    copy ?? why,
    ...(note ? [note] : []),
    `${button}: ${invitation_url}`,
    signIn,
    expectText,
    ...(returning ? [] : [`Keep these handy:\n${DOCUMENTS.map((d) => `- ${d}`).join("\n")}`]),
    `Questions? Use "Need help?" on the assessment page, or email ${helpEmail}.`,
    `---\nVarna Collective · Evidence to Impact\nYou received this because ${hotel ?? "Varna Collective"} asked for an assessment from ${enterprise_name}.`,
  ].join("\n\n");

  return { html, text, subject };
}

/** Same function under the name the callers use. */
export const generateInvitationEmail = renderInvitationEmail;
