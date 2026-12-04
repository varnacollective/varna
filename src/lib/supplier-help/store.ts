import "server-only";
import { z } from "zod/v4";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Exchange, FaqEntry } from "@/agents/support/answer-task";
import {
  DEFAULT_SETTINGS,
  HANDOFF_MESSAGE,
  REPLY_KINDS,
  type Asker,
  type HelpSettings,
  type HelpStore,
  type HelpUsage,
  type NewQuestion,
  type OpenReason,
  type ReplyKind,
  type SavedQuestion,
} from "@/agents/support/help";

/** Help chat data in Supabase (service role only). */

const num = z.union([z.number(), z.string()]).transform(Number);

const SettingsRow = z.object({
  ai_enabled: z.boolean(),
  // Optional until the migration that adds it has run.
  document_reading_enabled: z.boolean().optional(),
  notify_emails: z.array(z.string()),
  supplier_daily_questions: z.number().int(),
  supplier_total_questions: z.number().int(),
  max_question_chars: z.number().int(),
  // Optional until the migration that adds it has run.
  supplier_total_usd: num.optional(),
  hotel_monthly_usd: num,
  overall_monthly_usd: num,
  input_usd_per_million: num.nullable(),
  output_usd_per_million: num.nullable(),
});

const Usage = z.object({
  supplier_today: z.number(),
  supplier_total: z.number(),
  supplier_usd: num.optional(),
  hotel_month_usd: num,
  overall_month_usd: num,
  hotel_budget_usd: num.nullable(),
});

const QuestionRow = z.object({
  id: z.string(),
  question: z.string(),
  answer: z.string().nullable(),
  status: z.enum(["answered", "open"]),
  reply_kind: z.enum(REPLY_KINDS),
  created_at: z.string(),
  replied_at: z.string().nullable(),
});
const QUESTION_COLUMNS = "id, question, answer, status, reply_kind, created_at, replied_at";

export function toSaved(row: z.infer<typeof QuestionRow>): SavedQuestion {
  return {
    id: row.id,
    question: row.question,
    answer: row.answer,
    status: row.status,
    replyKind: row.reply_kind,
    createdAt: new Date(row.created_at),
    repliedAt: row.replied_at ? new Date(row.replied_at) : null,
  };
}

export function settingsFromRow(row: unknown): HelpSettings {
  const r = SettingsRow.parse(row);
  return {
    aiEnabled: r.ai_enabled,
    documentReadingEnabled: r.document_reading_enabled ?? DEFAULT_SETTINGS.documentReadingEnabled,
    notifyEmails: r.notify_emails,
    supplierDailyQuestions: r.supplier_daily_questions,
    supplierTotalQuestions: r.supplier_total_questions,
    maxQuestionChars: r.max_question_chars,
    supplierTotalUsd: r.supplier_total_usd ?? DEFAULT_SETTINGS.supplierTotalUsd,
    hotelMonthlyUsd: r.hotel_monthly_usd,
    overallMonthlyUsd: r.overall_monthly_usd,
    inputUsdPerMillion: r.input_usd_per_million,
    outputUsdPerMillion: r.output_usd_per_million,
  };
}

/** First moment of this calendar month, UTC. Budgets reset then. */
export function monthStart(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

export class SupabaseHelpStore implements HelpStore {
  constructor(private readonly db: SupabaseClient) {}

  async settings(): Promise<HelpSettings> {
    const { data, error } = await this.db.from("supplier_help_settings").select("*").eq("id", 1).maybeSingle<unknown>();
    if (error) throw new Error(`Reading help settings failed: ${error.message}`);
    return data ? settingsFromRow(data) : DEFAULT_SETTINGS;
  }

  async usage(asker: Asker, now: Date): Promise<HelpUsage> {
    const { data, error } = await this.db
      .rpc("supplier_help_usage", {
        p_invitation_id: asker.invitationId,
        p_client_id: asker.clientId,
        p_day_start: new Date(now.getTime() - 24 * 3_600_000).toISOString(),
        p_month_start: monthStart(now).toISOString(),
      })
      .overrideTypes<unknown, { merge: false }>();
    if (error) throw new Error(`Reading help usage failed: ${error.message}`);
    const u = Usage.parse(data);
    return {
      supplierToday: u.supplier_today,
      supplierTotal: u.supplier_total,
      supplierUsd: u.supplier_usd ?? 0,
      hotelMonthUsd: u.hotel_month_usd,
      overallMonthUsd: u.overall_month_usd,
      hotelBudgetUsd: u.hotel_budget_usd,
    };
  }

  async faq(): Promise<FaqEntry[]> {
    const { data, error } = await this.db
      .from("supplier_faq")
      .select("id, question, answer")
      .order("created_at")
      .overrideTypes<FaqEntry[], { merge: false }>();
    if (error) throw new Error(`Reading the facts failed: ${error.message}`);
    return data;
  }

  async savedAnswer(questionHash: string, faqVersion: string) {
    const query = this.db
      .from("supplier_questions")
      .select("answer, faq_ids, reply_kind")
      .eq("question_hash", questionHash)
      .eq("faq_version", faqVersion)
      .eq("source", "ai")
      // Not offers or typed yes/no: those depend on the conversation.
      .in("reply_kind", ["answer", "explain", "chat", "missing", "off_topic"])
      .order("created_at", { ascending: false })
      .limit(1);
    const { data, error } = await query.overrideTypes<
      { answer: string | null; faq_ids: string[]; reply_kind: ReplyKind }[],
      { merge: false }
    >();
    if (error) throw new Error(`Reading saved answers failed: ${error.message}`);
    const row = data[0];
    return row?.answer ? { answer: row.answer, faqIds: row.faq_ids, replyKind: row.reply_kind } : null;
  }

  async recent(invitationId: string, since: Date, limit: number): Promise<Exchange[]> {
    const { data, error } = await this.db
      .from("supplier_questions")
      .select("question, answer")
      .eq("invitation_id", invitationId)
      .gte("created_at", since.toISOString())
      .order("created_at", { ascending: false })
      .limit(limit)
      .overrideTypes<{ question: string; answer: string | null }[], { merge: false }>();
    if (error) throw new Error(`Reading the recent chat failed: ${error.message}`);
    return data.map((r) => ({ question: r.question, reply: r.answer ?? HANDOFF_MESSAGE })).reverse();
  }

  async saveQuestion(q: NewQuestion): Promise<SavedQuestion> {
    const { data, error } = await this.db
      .from("supplier_questions")
      .insert({
        invitation_id: q.invitationId,
        client_id: q.clientId,
        question: q.question,
        question_hash: q.questionHash,
        faq_version: q.faqVersion,
        status: q.status,
        answer: q.answer,
        source: q.source,
        faq_ids: q.faqIds,
        open_reason: q.openReason,
        reply_kind: q.replyKind,
        model: q.ai?.model ?? null,
        prompt_version: q.ai?.promptVersion ?? null,
        input_tokens: q.ai?.inputTokens ?? 0,
        output_tokens: q.ai?.outputTokens ?? 0,
        cost_usd: q.ai?.costUsd ?? 0,
        ai_attempts: q.ai?.attempts ?? null,
      })
      .select(QUESTION_COLUMNS)
      .single<unknown>();
    if (error) throw new Error(`Saving the question failed: ${error.message}`);
    return toSaved(QuestionRow.parse(data));
  }

  async pendingOffer(invitationId: string, since: Date): Promise<string | null> {
    const { data, error } = await this.db
      .from("supplier_questions")
      .select("id")
      .eq("invitation_id", invitationId)
      .eq("reply_kind", "offer")
      .gte("created_at", since.toISOString())
      .order("created_at", { ascending: false })
      .limit(1)
      .overrideTypes<{ id: string }[], { merge: false }>();
    if (error) throw new Error(`Reading offers failed: ${error.message}`);
    return data[0]?.id ?? null;
  }

  async settleOffer(invitationId: string, questionId: string, choice: "send" | "decline") {
    const update =
      choice === "send" ? { status: "open", reply_kind: "handoff", answer: null } : { reply_kind: "declined" };
    const { data, error } = await this.db
      .from("supplier_questions")
      .update(update)
      .eq("id", questionId)
      .eq("invitation_id", invitationId)
      .eq("reply_kind", "offer")
      .select(`${QUESTION_COLUMNS}, open_reason`)
      .maybeSingle<unknown>();
    if (error) throw new Error(`Updating the question failed: ${error.message}`);
    if (!data) return null;
    const row = QuestionRow.extend({ open_reason: z.string().nullable() }).parse(data);
    return { question: toSaved(row), reason: (row.open_reason ?? "not_in_faq") as OpenReason };
  }

  /** A supplier's chat, oldest first. */
  async history(invitationId: string, limit = 50): Promise<SavedQuestion[]> {
    const { data, error } = await this.db
      .from("supplier_questions")
      .select(QUESTION_COLUMNS)
      .eq("invitation_id", invitationId)
      .order("created_at", { ascending: false })
      .limit(limit)
      .overrideTypes<unknown[], { merge: false }>();
    if (error) throw new Error(`Reading the chat failed: ${error.message}`);
    return data.map((row) => toSaved(QuestionRow.parse(row))).reverse();
  }
}
