/**
 * The frame every supplier email shares (invitation, reminders): the Varna
 * name as text, "On behalf of <hotel>", one button, and a footer with the
 * link written out and why they got it.
 *
 * - Text, not an image, for the name: it shows at once, in every mail app,
 *   in light and dark mode, even with images blocked.
 * - Table layout with inline styles (max 600px wide) and an Outlook (VML)
 *   button, so it looks the same in Gmail, Outlook and phones.
 */

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

/** "9 January 2027", or null when there is no usable date. */
export function formatDate(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

// Colours chosen to read well on white and when mail apps darken the email.
export const ACCENT = "#9A4A2E";
const TEXT = "#1C1917";
const MUTED = "#57534E";
const LINE = "#E7E5E4";
export const FONT = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

/** One paragraph; `html` is already escaped. */
export const paragraph = (html: string, extra = "") =>
  `<p style="margin:0 0 16px 0;font-family:${FONT};font-size:16px;line-height:26px;color:${TEXT};${extra}">${html}</p>`;

/** A bulleted list; items are plain text. */
export const bullets = (items: readonly string[]) =>
  `<ul style="margin:0 0 16px 0;padding-left:20px;font-family:${FONT};font-size:16px;line-height:26px;color:${TEXT};">
${items.map((d) => `<li>${escapeHtml(d)}</li>`).join("\n")}
</ul>`;

/** The hotel's personal note, set off with a bar. Plain text. */
export const quote = (text: string) =>
  `<table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="margin:0 0 16px 0;"><tr><td style="border-left:3px solid ${ACCENT};padding:4px 0 4px 14px;font-family:${FONT};font-size:16px;line-height:26px;color:${TEXT};">${escapeHtml(text)}</td></tr></table>`;

/** The one button. */
export const button = (url: string, label: string) => `<table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="margin:8px 0 20px 0;">
<tr><td align="center">
<!--[if mso]>
<v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word" href="${escapeHtml(url)}" style="height:48px;v-text-anchor:middle;width:260px;" arcsize="12%" fillcolor="${ACCENT}" stroke="f">
<w:anchorlock/>
<center style="color:#FFFFFF;font-family:Arial,sans-serif;font-size:16px;font-weight:bold;">${label}</center>
</v:roundrect>
<![endif]-->
<!--[if !mso]><!-- -->
<a href="${escapeHtml(url)}" target="_blank" style="display:inline-block;background-color:${ACCENT};color:#FFFFFF;font-family:${FONT};font-size:16px;font-weight:bold;line-height:48px;text-decoration:none;padding:0 32px;border-radius:6px;">${label}</a>
<!--<![endif]-->
</td></tr>
</table>`;

export interface EmailFrame {
  subject: string;
  /** The line mail apps show after the subject. */
  preheader: string;
  hotel: string | null;
  /** The email's content, already HTML. */
  body: string;
  url: string;
  /** Ends "You received this because …". Plain text. */
  reason: string;
}

export function emailDocument({ subject, preheader, hotel, body, url, reason }: EmailFrame): string {
  return `<!DOCTYPE html>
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
${body}
</td></tr>
<tr><td style="padding:16px 28px 24px 28px;border-top:1px solid ${LINE};">
<p style="margin:0 0 8px 0;font-family:${FONT};font-size:14px;line-height:22px;color:${MUTED};">If the button doesn't work, copy this link into your browser:<br><a href="${escapeHtml(url)}" style="color:${ACCENT};word-break:break-all;">${escapeHtml(url)}</a></p>
<p style="margin:0;font-family:${FONT};font-size:14px;line-height:22px;color:${MUTED};">Varna Collective · Evidence to Impact. You received this because ${escapeHtml(reason)}</p>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}

/** The help line at the end of every email. */
export function helpLine(): { html: string; text: string } {
  const helpEmail = process.env.VARNA_HELP_EMAIL || "yuvraj@varnacollective.com";
  return {
    html: paragraph(
      `Questions? Use <strong>Need help?</strong> on the assessment page, or email <a href="mailto:${escapeHtml(helpEmail)}" style="color:${ACCENT};">${escapeHtml(helpEmail)}</a>.`,
    ),
    text: `Questions? Use "Need help?" on the assessment page, or email ${helpEmail}.`,
  };
}
