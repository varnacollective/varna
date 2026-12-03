/**
 * The reminder a supplier gets while their assessment isn't submitted.
 * Sent on behalf of the hotel, like the invitation, and just as short.
 *
 * - Not started: when they were asked, how long it takes, the same link.
 *   A supplier who can copy an earlier assessment is told it takes minutes.
 * - Started: how many required questions are answered, and what's left.
 * - The hotel's deadline, when it has one; the last reminder says it is the
 *   last and when the link closes.
 * - Always how to say they're not this hotel's supplier, which stops them.
 */

import { bullets, button, emailDocument, escapeHtml, formatDate, helpLine, paragraph as p } from "./layout";
import type { RenderedEmail } from "./invitation-template";

export interface ReminderEmailParams {
  contact_person: string;
  enterprise_name: string;
  invitation_url: string;
  client_name: string | null;
  /** When the invite went out (ISO). */
  invited_at: string | null;
  expires_at: string | null;
  /** The hotel's deadline (date), only when it's still ahead. */
  deadline: string | null;
  last: boolean;
  /** Null when they haven't started. `missing` is the required questions left, in form order. */
  progress: { answered: number; total: number; missing: readonly string[] } | null;
  /** They've submitted an assessment before and can copy it into this one. */
  can_copy: boolean;
}

/** How many unanswered questions are named; the rest are counted. */
const SHOWN = 5;

export function renderReminderEmail(params: ReminderEmailParams): RenderedEmail {
  const { enterprise_name: company, invitation_url: url, last, progress, can_copy } = params;
  const hotel = params.client_name?.trim() || null;
  const name = params.contact_person.trim();
  const invited = formatDate(params.invited_at);
  const closes = formatDate(params.expires_at);
  const deadline = formatDate(params.deadline);

  const label = last ? "Last reminder" : "Reminder";
  const subject = progress
    ? `${label}: finish your sustainability assessment${hotel ? ` for ${hotel}` : ""}`
    : hotel
      ? `${label}: ${hotel} is waiting for your sustainability assessment`
      : `${label}: sustainability assessment for ${company}`;

  const greeting = name ? `Dear ${name},` : "Hello,";
  const lead = progress
    ? `Thank you for starting your sustainability assessment${hotel ? ` for ${hotel}` : ""}. ` +
      (progress.missing.length === 0
        ? "Every required question is answered, so it only needs to be submitted."
        : `You've answered ${progress.answered} of ${progress.total} required questions, and your answers are saved.`)
    : `${invited ? `On ${invited}, ` : ""}${hotel ?? "Varna Collective"} asked ${company} to complete a short sustainability assessment${
        hotel ? " with Varna Collective" : ""
      }. It hasn't been started yet.`;

  const howLong = can_copy
    ? "You've completed a Varna assessment before, so you can copy your earlier answers and documents into this one, check them and submit. It only takes a few minutes."
    : "It takes about 20–30 minutes, and your answers save as you go, so you can stop and come back anytime.";

  const left = progress?.missing ?? [];
  const listed = left.length > SHOWN ? [...left.slice(0, SHOWN - 1), `and ${left.length - (SHOWN - 1)} more`] : [...left];

  const action = progress ? "Continue your assessment" : can_copy ? "Open your assessment" : "Begin your assessment";

  const when = [
    deadline ? `${hotel ?? "Varna Collective"} would like it by ${deadline}.` : null,
    last
      ? `This is the last reminder${closes ? `: the link closes on ${closes}` : ""}.`
      : closes
        ? `The link is open until ${closes}.`
        : null,
  ]
    .filter(Boolean)
    .join(" ");

  const signIn = "When you open the link, we'll email a 6-digit sign-in code to this address.";
  const notOurs = hotel
    ? `Not a supplier to ${hotel}? Open the link and choose "Not a supplier to this hotel?", and the reminders will stop.`
    : null;

  const preheader = last
    ? `The last reminder${closes ? `: the link closes on ${closes}` : ""}.`
    : progress
      ? left.length === 0
        ? "Every required question is answered. It only needs to be submitted."
        : `${progress.answered} of ${progress.total} required questions answered. Pick up where you left off.`
      : can_copy
        ? "Copy your earlier answers, check them, and submit."
        : "About 20–30 minutes. Save and come back anytime.";

  const help = helpLine();
  const body = [
    p(escapeHtml(greeting)),
    p(escapeHtml(lead)),
    ...(progress
      ? listed.length > 0
        ? [p("<strong>Still to answer:</strong>", "margin-bottom:8px;"), bullets(listed)]
        : []
      : [p(escapeHtml(howLong))]),
    button(url, action),
    ...(when ? [p(escapeHtml(when), last ? "font-weight:bold;" : "")] : []),
    ...(progress ? [] : [p(escapeHtml(signIn))]),
    ...(notOurs ? [p(escapeHtml(notOurs))] : []),
    help.html,
  ].join("\n");

  const reason = `${hotel ?? "Varna Collective"} asked for an assessment from ${company}. Reminders stop once it's submitted.`;
  const html = emailDocument({ subject, preheader, hotel, body, url, reason });

  const text = [
    greeting,
    lead,
    ...(progress ? (listed.length > 0 ? [`Still to answer:\n${listed.map((q) => `- ${q}`).join("\n")}`] : []) : [howLong]),
    `${action}: ${url}`,
    ...(when ? [when] : []),
    ...(progress ? [] : [signIn]),
    ...(notOurs ? [notOurs] : []),
    help.text,
    `---\nVarna Collective · Evidence to Impact\nYou received this because ${reason}`,
  ].join("\n\n");

  return { html, text, subject };
}
