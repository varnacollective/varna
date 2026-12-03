/**
 * The invitation email a supplier gets: short, plain, and sent on behalf of
 * the hotel that asked (never "Varna invites you"). Its frame (name, button,
 * footer) is shared with the reminders, in `layout.ts`.
 *
 * - The supplier signs in with a code sent to this address, so the email
 *   doesn't suggest forwarding the link.
 * - A supplier who has already submitted an assessment gets the
 *   existing-supplier version: they can copy their latest answers and
 *   documents, check them and submit. It never names the other hotel.
 */

import { bullets, button as buttonHtml, emailDocument, escapeHtml, formatDate, helpLine, paragraph as p, quote } from "./layout";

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

const DOCUMENTS = [
  "GST and Udyam certificates",
  "Any environmental, social or craft certificates",
  "ESI document (if you have one)",
  "Ethics or sourcing policy",
  "Photos or videos of how you make your products (optional)",
];

export function renderInvitationEmail(params: InvitationEmailParams): RenderedEmail {
  const { contact_person, enterprise_name, invitation_url, client_name, personal_note, expires_at, validity_days, returning } = params;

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

  const help = helpLine();
  const body = [
    p(escapeHtml(greeting)),
    p(escapeHtml(ask)),
    p(escapeHtml(copy ?? why)),
    ...(note ? [quote(note)] : []),
    buttonHtml(invitation_url, button),
    p(escapeHtml(signIn)),
    p(expect),
    ...(returning ? [] : [p("<strong>Keep these handy:</strong>", "margin-bottom:8px;"), bullets(DOCUMENTS)]),
    help.html,
  ].join("\n");

  const html = emailDocument({
    subject,
    preheader,
    hotel,
    body,
    url: invitation_url,
    reason: `${hotel ?? "Varna Collective"} asked for an assessment from ${enterprise_name}.`,
  });

  const text = [
    greeting,
    ask,
    copy ?? why,
    ...(note ? [note] : []),
    `${button}: ${invitation_url}`,
    signIn,
    expectText,
    ...(returning ? [] : [`Keep these handy:\n${DOCUMENTS.map((d) => `- ${d}`).join("\n")}`]),
    help.text,
    `---\nVarna Collective · Evidence to Impact\nYou received this because ${hotel ?? "Varna Collective"} asked for an assessment from ${enterprise_name}.`,
  ].join("\n\n");

  return { html, text, subject };
}

/** Same function under the name the callers use. */
export const generateInvitationEmail = renderInvitationEmail;
