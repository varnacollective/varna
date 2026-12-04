/**
 * The supplier help chat: one question in, one reply out.
 *
 *   refused   empty, too long, or the supplier is over their question limits
 *             (per day or in total). Nothing is saved; they're told why. The
 *             limits also cap how many emails one supplier can send the team.
 *   answered  saved with one of these reply kinds:
 *     answer     from the facts, by the AI or from a saved answer to the
 *                same question (no new AI call)
 *     explain    what a form question or term means
 *     chat       small talk (hi, thanks, ok)
 *     confirmed  a typed yes or no to the last offer ("nah no need"); works
 *                like tapping its button
 *     missing    fixed text; the page lists the required questions left
 *     off_topic  fixed text; the page offers a way back to the form
 *     offer      the chat can't answer, and asks whether to send the question
 *                to the team. Nothing reaches the team until the supplier
 *                says yes (settleOffer); then it's open and the team is
 *                emailed, every time. "No thanks" marks it declined.
 *   The AI isn't asked when it's off or a budget is used up; they get the
 *   offer straight away.
 *
 * Every AI call's tokens and cost are saved with the question.
 */
import { createHash } from "node:crypto";
import type { AiExecutor } from "../list/ai/task";
import {
  ANSWER_PROMPT_VERSION,
  answerQuestionTask,
  citedIds,
  type Exchange,
  type FaqEntry,
  type HandoffReason,
} from "./answer-task";

export interface HelpSettings {
  /** The help chat's AI. */
  aiEnabled: boolean;
  /** Reading uploaded documents to fill in answers. */
  documentReadingEnabled: boolean;
  /** Who is emailed when a question needs the team. */
  notifyEmails: string[];
  supplierDailyQuestions: number;
  supplierTotalQuestions: number;
  maxQuestionChars: number;
  /** Most AI spend for one supplier, ever (help chat and document reading), in US dollars. */
  supplierTotalUsd: number;
  /** Default monthly AI budget per hotel, in US dollars. */
  hotelMonthlyUsd: number;
  /** Monthly AI budget over all hotels, in US dollars. */
  overallMonthlyUsd: number;
  /** Price per million tokens. The AI stays off until both are set. */
  inputUsdPerMillion: number | null;
  outputUsdPerMillion: number | null;
}

export const DEFAULT_SETTINGS: HelpSettings = {
  aiEnabled: false,
  documentReadingEnabled: true,
  notifyEmails: [],
  supplierDailyQuestions: 20,
  supplierTotalQuestions: 100,
  maxQuestionChars: 500,
  supplierTotalUsd: 0.25,
  hotelMonthlyUsd: 10,
  overallMonthlyUsd: 50,
  inputUsdPerMillion: null,
  outputUsdPerMillion: null,
};

export interface HelpUsage {
  supplierToday: number;
  supplierTotal: number;
  /** The supplier's AI spend so far, help chat and document reading. */
  supplierUsd: number;
  /** This month's AI spend, help chat and document reading. */
  hotelMonthUsd: number;
  overallMonthUsd: number;
  /** This hotel's own budget, if one is set; otherwise the default applies. */
  hotelBudgetUsd: number | null;
}

/** Who is asking: from the signed-in invitation, never from the request. */
export interface Asker {
  invitationId: string;
  /** Hotel code, or null for "Varna Collective". */
  clientId: string | null;
  enterpriseName: string;
}

export type QuestionSource = "ai" | "cache" | "team";
/** What kind of reply the supplier got; the page adds buttons to some (see the top of this file). */
export type ReplyKind =
  | "answer"
  | "explain"
  | "chat"
  | "confirmed"
  | "missing"
  | "off_topic"
  | "offer"
  | "declined"
  | "handoff";
export const REPLY_KINDS = [
  "answer",
  "explain",
  "chat",
  "confirmed",
  "missing",
  "off_topic",
  "offer",
  "declined",
  "handoff",
] as const satisfies readonly ReplyKind[];
export type QuestionStatus = "answered" | "open";
export type OpenReason = HandoffReason | "no_faq" | "ai_off" | "budget" | "ai_failed" | "supplier_limit";

export interface AiCallRecord {
  model: string | null;
  promptVersion: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  /** Every try, raw, as evidence. */
  attempts: unknown[];
}

export interface NewQuestion {
  invitationId: string;
  clientId: string | null;
  question: string;
  questionHash: string;
  faqVersion: string;
  status: QuestionStatus;
  answer: string | null;
  source: QuestionSource | null;
  faqIds: string[];
  openReason: OpenReason | null;
  replyKind: ReplyKind;
  ai: AiCallRecord | null;
}

export interface SavedQuestion {
  id: string;
  question: string;
  answer: string | null;
  status: QuestionStatus;
  replyKind: ReplyKind;
  createdAt: Date;
  /** When the team replied, if it has. */
  repliedAt: Date | null;
}

export interface HelpStore {
  settings(): Promise<HelpSettings>;
  usage(asker: Asker, now: Date): Promise<HelpUsage>;
  /** The team's facts, in order. */
  faq(): Promise<FaqEntry[]>;
  /** An earlier AI answer to the same question, with the same facts and form section. */
  savedAnswer(questionHash: string, faqVersion: string): Promise<{ answer: string; faqIds: string[]; replyKind: ReplyKind } | null>;
  /** This supplier's latest offer still waiting for a yes or no, since a moment. */
  pendingOffer(invitationId: string, since: Date): Promise<string | null>;
  /** This supplier's last few exchanges since a moment, oldest first. */
  recent(invitationId: string, since: Date, limit: number): Promise<Exchange[]>;
  saveQuestion(question: NewQuestion): Promise<SavedQuestion>;
  /**
   * The supplier's answer to an offer: "send" makes it an open question for
   * the team, "decline" closes it. Only this supplier's own offers change;
   * null when there is no such offer.
   */
  settleOffer(
    invitationId: string,
    questionId: string,
    choice: "send" | "decline",
  ): Promise<{ question: SavedQuestion; reason: OpenReason } | null>;
}

export interface TeamNotifier {
  questionWaiting(to: readonly string[], asker: Asker, question: SavedQuestion, reason: OpenReason): Promise<void>;
}

export type AskOutcome =
  | { kind: "refused"; message: string }
  /** `settled`: an earlier offer this message said yes or no to. */
  | { kind: "answered"; question: SavedQuestion; settled?: SavedQuestion };

export interface HelpDeps {
  store: HelpStore;
  notifier: TeamNotifier;
  /** Null when the AI isn't set up (no key or model). */
  executor: AiExecutor | null;
}

/** Shown on an open question until the team replies. */
export const HANDOFF_MESSAGE = "Sent. The Varna team will reply here and by email.";
const SEND_ASK = "Would you like me to send your question to the Varna team? They'll reply here and by email.";
export const OFFER_MESSAGE = `I don't have an answer to that yet. ${SEND_ASK}`;
/** When the AI can't be asked (off, budget used up, supplier over their limits). */
export const MANUAL_OFFER_MESSAGE = `I can't answer questions automatically right now. ${SEND_ASK}`;
export const MISSING_MESSAGE = "Here's what's still required. Tap a question to go to it.";
export const OFF_TOPIC_MESSAGE = "I can only help with this assessment.";
export const DECLINED_MESSAGE = "OK. You can ask something else, or keep filling in the form.";

/** How much of the chat the AI sees: the last 5 exchanges from the last hour. */
export const HISTORY_EXCHANGES = 5;
export const HISTORY_WINDOW_MS = 60 * 60_000;

/** Same question, same key: case, spacing and punctuation don't matter. */
export function questionHash(question: string): string {
  const normal = question
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  return createHash("sha256").update(normal).digest("hex");
}

/** Changes whenever a fact or the form section changes, so saved answers never outlive their source. */
export function faqVersion(entries: readonly FaqEntry[], section = ""): string {
  const content = entries.map((e) => [e.id, e.question, e.answer]);
  return createHash("sha256")
    .update(JSON.stringify([content, section.trim()]))
    .digest("hex")
    .slice(0, 16);
}

export function costUsd(inputTokens: number, outputTokens: number, settings: HelpSettings): number {
  const inPrice = settings.inputUsdPerMillion ?? 0;
  const outPrice = settings.outputUsdPerMillion ?? 0;
  return (inputTokens * inPrice + outputTokens * outPrice) / 1_000_000;
}

/**
 * Whether the AI budgets have room: the supplier's own (ever), the hotel's
 * this month, and all hotels' this month. The help chat and document reading
 * share them.
 */
export function overBudget(settings: HelpSettings, usage: HelpUsage): "budget" | "supplier_limit" | null {
  const hotelBudget = usage.hotelBudgetUsd ?? settings.hotelMonthlyUsd;
  if (usage.hotelMonthUsd >= hotelBudget || usage.overallMonthUsd >= settings.overallMonthlyUsd) return "budget";
  if (usage.supplierUsd >= settings.supplierTotalUsd) return "supplier_limit";
  return null;
}

/** Why the AI may not answer now, or null if it may. */
export function aiBlocked(settings: HelpSettings, usage: HelpUsage): "ai_off" | "budget" | "supplier_limit" | null {
  if (!settings.aiEnabled || settings.inputUsdPerMillion === null || settings.outputUsdPerMillion === null) return "ai_off";
  return overBudget(settings, usage);
}

export async function askQuestion(
  deps: HelpDeps,
  asker: Asker,
  rawQuestion: string,
  now: Date,
  section = "",
): Promise<AskOutcome> {
  const question = rawQuestion.trim();
  const settings = await deps.store.settings();
  if (question.length === 0) return { kind: "refused", message: "Please type your question." };
  if (question.length > settings.maxQuestionChars) {
    return { kind: "refused", message: `Please keep your question under ${String(settings.maxQuestionChars)} characters.` };
  }

  const usage = await deps.store.usage(asker, now);
  if (usage.supplierTotal >= settings.supplierTotalQuestions) {
    return { kind: "refused", message: "You've reached the question limit for this assessment." };
  }
  if (usage.supplierToday >= settings.supplierDailyQuestions) {
    return {
      kind: "refused",
      message: `You've asked ${String(settings.supplierDailyQuestions)} questions today, the most for one day. Please ask again tomorrow.`,
    };
  }

  const entries = await deps.store.faq();
  const hash = questionHash(question);
  const version = faqVersion(entries, section);
  const base = { invitationId: asker.invitationId, clientId: asker.clientId, question, questionHash: hash, faqVersion: version };

  const save = async (fields: Omit<NewQuestion, keyof typeof base | "status">): Promise<AskOutcome> => ({
    kind: "answered",
    question: await deps.store.saveQuestion({ ...base, status: "answered", ...fields }),
  });
  const offer = (reason: OpenReason, ai: AiCallRecord | null, manual: boolean) =>
    save({
      answer: manual ? MANUAL_OFFER_MESSAGE : OFFER_MESSAGE,
      source: null,
      faqIds: [],
      openReason: reason,
      replyKind: "offer",
      ai,
    });

  // A saved answer is reused only when the question stands alone: after
  // earlier messages, "and the second one?" means something different each time.
  const history = await deps.store.recent(asker.invitationId, new Date(now.getTime() - HISTORY_WINDOW_MS), HISTORY_EXCHANGES);
  const saved = history.length === 0 ? await deps.store.savedAnswer(hash, version) : null;
  if (saved) {
    return save({ answer: saved.answer, source: "cache", faqIds: saved.faqIds, openReason: null, replyKind: saved.replyKind, ai: null });
  }

  const blocked = deps.executor ? aiBlocked(settings, usage) : "ai_off";
  if (blocked || !deps.executor) return offer(blocked ?? "ai_off", null, true);

  const result = await deps.executor.run(answerQuestionTask(entries, question, { history, section }));
  const inputTokens = result.attempts.reduce((sum, a) => sum + a.inputTokens, 0);
  const outputTokens = result.attempts.reduce((sum, a) => sum + a.outputTokens, 0);
  const ai: AiCallRecord = {
    model: result.ok ? result.model : (result.attempts.find((a) => a.model)?.model ?? null),
    promptVersion: ANSWER_PROMPT_VERSION,
    inputTokens,
    outputTokens,
    costUsd: costUsd(inputTokens, outputTokens, settings),
    attempts: result.attempts,
  };

  if (!result.ok) return offer("ai_failed", ai, false);
  if (result.output.type === "confirm") {
    const since = new Date(now.getTime() - HISTORY_WINDOW_MS);
    const offerId = await deps.store.pendingOffer(asker.invitationId, since);
    const choice = result.output.send ? "send" : "decline";
    const settled = offerId ? await settleOffer(deps, asker, offerId, choice) : null;
    const answer = settled && choice === "send" ? "Done. I've sent it to the Varna team." : DECLINED_MESSAGE;
    const outcome = await save({ answer, source: "ai", faqIds: [], openReason: null, replyKind: "confirmed", ai });
    return settled && outcome.kind === "answered" ? { ...outcome, settled } : outcome;
  }
  const output = result.output;
  if (output.type === "handoff") return offer(output.reason === "not_covered" ? "not_in_faq" : "needs_person", ai, false);

  const text =
    output.type === "answer" || output.type === "explain" || output.type === "chat"
      ? output.text
      : output.type === "missing"
        ? MISSING_MESSAGE
        : OFF_TOPIC_MESSAGE;
  return save({ answer: text, source: "ai", faqIds: citedIds(output, entries), openReason: null, replyKind: output.type, ai });
}

/**
 * The supplier said yes or no to sending a question to the team. On yes the
 * team is emailed (the question limits cap how many one supplier can send).
 */
export async function settleOffer(
  deps: Pick<HelpDeps, "store" | "notifier">,
  asker: Asker,
  questionId: string,
  choice: "send" | "decline",
): Promise<SavedQuestion | null> {
  const settled = await deps.store.settleOffer(asker.invitationId, questionId, choice);
  if (!settled || choice === "decline") return settled?.question ?? null;
  const settings = await deps.store.settings();
  if (settings.notifyEmails.length > 0) {
    await deps.notifier
      .questionWaiting(settings.notifyEmails, asker, settled.question, settled.reason)
      .catch(() => undefined);
  }
  return settled.question;
}
