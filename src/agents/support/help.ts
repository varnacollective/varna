/**
 * The supplier help chat: one question in, one outcome out.
 *
 *   refused     empty or too long. Nothing is saved; the supplier is told why.
 *   answered    from the FAQ, by the AI or from a saved answer to the same
 *               question (no new AI call).
 *   handed_off  saved for the team, who are emailed. Happens when the FAQ
 *               doesn't cover it, the AI is off, a budget is used up, the
 *               supplier is over their own AI limits (questions per day or
 *               in total), or the AI fails. The supplier never sees an error.
 *               Past their limits, only the first question each day emails
 *               the team (spam guard); the rest are still saved.
 *
 * Every AI call's tokens and cost are saved with the question.
 */
import { createHash } from "node:crypto";
import type { AiExecutor } from "../list/ai/task";
import { ANSWER_PROMPT_VERSION, answerQuestionTask, citedIds, type FaqEntry, type HandoffReason } from "./answer-task";

export interface HelpSettings {
  aiEnabled: boolean;
  /** Who is emailed when a question needs the team. */
  notifyEmails: string[];
  supplierDailyQuestions: number;
  supplierTotalQuestions: number;
  maxQuestionChars: number;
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
  notifyEmails: [],
  supplierDailyQuestions: 20,
  supplierTotalQuestions: 100,
  maxQuestionChars: 500,
  hotelMonthlyUsd: 5,
  overallMonthlyUsd: 20,
  inputUsdPerMillion: null,
  outputUsdPerMillion: null,
};

export interface HelpUsage {
  supplierToday: number;
  supplierTotal: number;
  hotelMonthUsd: number;
  overallMonthUsd: number;
  /** This hotel's own budget, if one is set; otherwise the default applies. */
  hotelBudgetUsd: number | null;
}

/** Who is asking: from the signed-in invitation, never from the request. */
export interface Asker {
  invitationId: string;
  /** Hotel code, or null for "No hotel". */
  clientId: string | null;
  enterpriseName: string;
}

export type QuestionSource = "ai" | "cache" | "team";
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
  ai: AiCallRecord | null;
}

export interface SavedQuestion {
  id: string;
  question: string;
  answer: string | null;
  status: QuestionStatus;
  createdAt: Date;
}

export interface HelpStore {
  settings(): Promise<HelpSettings>;
  usage(asker: Asker, now: Date): Promise<HelpUsage>;
  /** Entries for all hotels plus this hotel's own. */
  faq(clientId: string | null): Promise<FaqEntry[]>;
  /** An earlier AI answer to the same question, with the same FAQ. */
  savedAnswer(clientId: string | null, questionHash: string, faqVersion: string): Promise<{ answer: string; faqIds: string[] } | null>;
  saveQuestion(question: NewQuestion): Promise<SavedQuestion>;
}

export interface TeamNotifier {
  questionWaiting(to: readonly string[], asker: Asker, question: SavedQuestion, reason: OpenReason): Promise<void>;
}

export type AskOutcome =
  | { kind: "refused"; message: string }
  | { kind: "answered"; question: SavedQuestion }
  | { kind: "handed_off"; question: SavedQuestion };

export interface HelpDeps {
  store: HelpStore;
  notifier: TeamNotifier;
  /** Null when the AI isn't set up (no key or model). */
  executor: AiExecutor | null;
}

export const HANDOFF_MESSAGE =
  "Thanks for your question. I've passed it to the Varna team, and they'll reply to you by email and here.";

/** Same question, same key: case, spacing and punctuation don't matter. */
export function questionHash(question: string): string {
  const normal = question
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  return createHash("sha256").update(normal).digest("hex");
}

/** Changes whenever any FAQ entry this hotel sees changes, so saved answers never outlive their source. */
export function faqVersion(entries: readonly FaqEntry[]): string {
  const content = entries.map((e) => [e.id, e.question, e.answer]);
  return createHash("sha256").update(JSON.stringify(content)).digest("hex").slice(0, 16);
}

export function costUsd(inputTokens: number, outputTokens: number, settings: HelpSettings): number {
  const inPrice = settings.inputUsdPerMillion ?? 0;
  const outPrice = settings.outputUsdPerMillion ?? 0;
  return (inputTokens * inPrice + outputTokens * outPrice) / 1_000_000;
}

/** Why the AI may not answer now, or null if it may. */
export function aiBlocked(settings: HelpSettings, usage: HelpUsage): "ai_off" | "budget" | null {
  if (!settings.aiEnabled || settings.inputUsdPerMillion === null || settings.outputUsdPerMillion === null) return "ai_off";
  const hotelBudget = usage.hotelBudgetUsd ?? settings.hotelMonthlyUsd;
  if (usage.hotelMonthUsd >= hotelBudget || usage.overallMonthUsd >= settings.overallMonthlyUsd) return "budget";
  return null;
}

export async function askQuestion(deps: HelpDeps, asker: Asker, rawQuestion: string, now: Date): Promise<AskOutcome> {
  const question = rawQuestion.trim();
  const settings = await deps.store.settings();
  if (question.length === 0) return { kind: "refused", message: "Please type your question." };
  if (question.length > settings.maxQuestionChars) {
    return { kind: "refused", message: `Please keep your question under ${String(settings.maxQuestionChars)} characters.` };
  }

  const usage = await deps.store.usage(asker, now);
  const overToday = usage.supplierToday >= settings.supplierDailyQuestions;
  const overTotal = usage.supplierTotal >= settings.supplierTotalQuestions;
  // The first question past a limit emails the team; later ones are saved quietly.
  const alreadyOver =
    usage.supplierToday > settings.supplierDailyQuestions || usage.supplierTotal > settings.supplierTotalQuestions;

  const entries = await deps.store.faq(asker.clientId);
  const hash = questionHash(question);
  const version = faqVersion(entries);
  const base = { invitationId: asker.invitationId, clientId: asker.clientId, question, questionHash: hash, faqVersion: version };

  const handOff = async (reason: OpenReason, ai: AiCallRecord | null): Promise<AskOutcome> => {
    const saved = await deps.store.saveQuestion({
      ...base,
      status: "open",
      answer: null,
      source: null,
      faqIds: [],
      openReason: reason,
      ai,
    });
    if (settings.notifyEmails.length > 0 && !(reason === "supplier_limit" && alreadyOver)) {
      await deps.notifier.questionWaiting(settings.notifyEmails, asker, saved, reason).catch(() => undefined);
    }
    return { kind: "handed_off", question: saved };
  };

  if (entries.length === 0) return handOff("no_faq", null);

  const saved = await deps.store.savedAnswer(asker.clientId, hash, version);
  if (saved) {
    const question = await deps.store.saveQuestion({
      ...base,
      status: "answered",
      answer: saved.answer,
      source: "cache",
      faqIds: saved.faqIds,
      openReason: null,
      ai: null,
    });
    return { kind: "answered", question };
  }

  if (overToday || overTotal) return handOff("supplier_limit", null);

  const blocked = deps.executor ? aiBlocked(settings, usage) : "ai_off";
  if (blocked || !deps.executor) return handOff(blocked ?? "ai_off", null);

  const result = await deps.executor.run(answerQuestionTask(entries, question));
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

  if (!result.ok) return handOff("ai_failed", ai);
  if (result.output.status === "handoff") return handOff(result.output.reason, ai);

  const answered = await deps.store.saveQuestion({
    ...base,
    status: "answered",
    answer: result.output.answer,
    source: "ai",
    faqIds: citedIds(result.output, entries),
    openReason: null,
    ai,
  });
  return { kind: "answered", question: answered };
}
