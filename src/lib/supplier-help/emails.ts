/**
 * The help chat's two emails: "a supplier needs an answer" to the team, and
 * the team's reply to the supplier. Supplier text is escaped: it is data.
 */

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function paragraphs(text: string): string {
  return text
    .split(/\n{2,}/)
    .map((p) => `<p>${escapeHtml(p).replace(/\n/g, "<br>")}</p>`)
    .join("\n");
}

const REASONS: Record<string, string> = {
  no_faq: "The FAQ is empty, so every question comes to you.",
  not_in_faq: "The FAQ doesn't cover it.",
  needs_person: "It needs a person to act.",
  off_topic: "It isn't about the assessment.",
  ai_off: "The AI is switched off.",
  budget: "The AI budget is used up for this month.",
  ai_failed: "The AI couldn't give a checked answer.",
  supplier_limit: "The supplier has used up their AI allowance, so the AI didn't answer.",
};

export function teamQuestionEmail(input: {
  enterpriseName: string;
  hotelName: string;
  question: string;
  reason: string;
  answerUrl: string;
}): { subject: string; text: string; html: string } {
  const why = REASONS[input.reason] ?? "It needs the team.";
  const subject = `Supplier question from ${input.enterpriseName.slice(0, 80)}`;
  const text = [
    `${input.enterpriseName} (${input.hotelName}) asked:`,
    input.question,
    `Why it came to you: ${why}`,
    `Answer it here: ${input.answerUrl}`,
  ].join("\n\n");
  const html = `<p><strong>${escapeHtml(input.enterpriseName)}</strong> (${escapeHtml(input.hotelName)}) asked:</p>
<blockquote style="border-left:3px solid #ccc;margin:12px 0;padding:4px 12px">${paragraphs(input.question)}</blockquote>
<p>Why it came to you: ${escapeHtml(why)}</p>
<p><a href="${escapeHtml(input.answerUrl)}">Answer it on the dashboard</a></p>`;
  return { subject, text, html };
}

export function supplierReplyEmail(input: {
  contactName: string;
  question: string;
  reply: string;
  invitationUrl: string;
}): { subject: string; text: string; html: string } {
  const subject = "Answer to your question about the Varna assessment";
  const greeting = input.contactName.trim() ? `Hello ${input.contactName.trim()},` : "Hello,";
  const text = [
    greeting,
    `You asked: "${input.question}"`,
    input.reply,
    `You can see this answer and continue your assessment here: ${input.invitationUrl}`,
    "Varna Collective",
  ].join("\n\n");
  const html = `<p>${escapeHtml(greeting)}</p>
<p>You asked:</p>
<blockquote style="border-left:3px solid #ccc;margin:12px 0;padding:4px 12px">${paragraphs(input.question)}</blockquote>
${paragraphs(input.reply)}
<p>You can see this answer and continue your assessment <a href="${escapeHtml(input.invitationUrl)}">here</a>.</p>
<p>Varna Collective</p>`;
  return { subject, text, html };
}
