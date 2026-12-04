import "server-only";
import { z } from "zod/v4";
import type { HelpSettings } from "@/agents/support/help";
import { emailSender } from "@/lib/email-outbox/config";
import { maskEmail } from "@/lib/email-outbox/mask";
import { createAdminClient } from "@/utils/supabase/admin";
import { siteUrl } from "./config";
import { supplierReplyEmail } from "./emails";
import { monthStart, SupabaseHelpStore } from "./store";

/** What superadmin pages and APIs do with the help chat. */

export interface AdminQuestion {
  id: string;
  invitationId: string;
  enterpriseName: string;
  hotelId: string | null;
  question: string;
  answer: string | null;
  status: "answered" | "open";
  source: "ai" | "cache" | "team" | null;
  openReason: string | null;
  costUsd: number;
  repliedBy: string | null;
  replyEmailed: boolean | null;
  createdAt: string;
}

export interface FaqRow {
  id: string;
  question: string;
  answer: string;
  updatedAt: string;
}

export interface HotelSpend {
  hotelId: string | null;
  questions: number;
  aiQuestions: number;
  /** Documents read by AI (each read of a file, tries included in its cost). */
  documentsRead: number;
  /** Help chat and document reading. */
  costUsd: number;
  budgetUsd: number | null;
}

export interface Suggestion {
  question: string;
  count: number;
  hotelIds: (string | null)[];
}

const QuestionRow = z.object({
  id: z.string(),
  invitation_id: z.string(),
  client_id: z.string().nullable(),
  question: z.string(),
  answer: z.string().nullable(),
  status: z.enum(["answered", "open"]),
  source: z.enum(["ai", "cache", "team"]).nullable(),
  open_reason: z.string().nullable(),
  cost_usd: z.union([z.number(), z.string()]).transform(Number),
  replied_by: z.string().nullable(),
  reply_emailed: z.boolean().nullable(),
  created_at: z.string(),
  invitation: z.object({ enterprise_name: z.string() }).nullable(),
});

const QUESTION_COLUMNS =
  "id, invitation_id, client_id, question, answer, status, source, open_reason, cost_usd, replied_by, reply_emailed, created_at, invitation:partner_invitations(enterprise_name)";

function toAdminQuestion(raw: unknown): AdminQuestion {
  const r = QuestionRow.parse(raw);
  return {
    id: r.id,
    invitationId: r.invitation_id,
    enterpriseName: r.invitation?.enterprise_name ?? "Unknown supplier",
    hotelId: r.client_id,
    question: r.question,
    answer: r.answer,
    status: r.status,
    source: r.source,
    openReason: r.open_reason,
    costUsd: r.cost_usd,
    repliedBy: r.replied_by,
    replyEmailed: r.reply_emailed,
    createdAt: r.created_at,
  };
}

export async function listQuestions(filter: "open" | "all", limit = 200): Promise<AdminQuestion[]> {
  let query = createAdminClient()
    .from("supplier_questions")
    .select(QUESTION_COLUMNS)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (filter === "open") query = query.eq("status", "open");
  const { data, error } = await query.overrideTypes<unknown[], { merge: false }>();
  if (error) throw new Error(`Reading questions failed: ${error.message}`);
  return data.map(toAdminQuestion);
}

export async function openQuestionCount(): Promise<number> {
  const { count, error } = await createAdminClient()
    .from("supplier_questions")
    .select("id", { count: "exact", head: true })
    .eq("status", "open");
  if (error) return 0;
  return count ?? 0;
}

export const ReplyBody = z.strictObject({ reply: z.string().trim().min(1).max(4000) });

export type ReplyOutcome = { ok: true; emailed: boolean } | { ok: false; status: number; error: string };

/** Saves the team's answer, shows it in the supplier's chat and emails it to them. */
export async function replyToQuestion(id: string, reply: string, by: string): Promise<ReplyOutcome> {
  const db = createAdminClient();
  const { data, error } = await db
    .from("supplier_questions")
    .select("id, question, invitation:partner_invitations(contact_person, contact_email, slug, invitation_url)")
    .eq("id", id)
    .maybeSingle<{
      id: string;
      question: string;
      invitation: { contact_person: string; contact_email: string; slug: string; invitation_url: string | null } | null;
    }>();
  if (error) return { ok: false, status: 500, error: error.message };
  if (!data?.invitation) return { ok: false, status: 404, error: "Question not found." };

  const { error: saveError } = await db
    .from("supplier_questions")
    .update({ answer: reply, status: "answered", source: "team", replied_at: new Date().toISOString(), replied_by: by })
    .eq("id", id);
  if (saveError) return { ok: false, status: 500, error: saveError.message };

  const inv = data.invitation;
  const email = supplierReplyEmail({
    contactName: inv.contact_person,
    question: data.question,
    reply,
    invitationUrl: inv.invitation_url ?? `${siteUrl()}/invitation/${inv.slug}`,
  });
  let emailed = false;
  try {
    const result = await emailSender().send({ to: inv.contact_email, ...email });
    emailed = result.ok;
    if (!result.ok) console.error(`[supplier-help] Reply to ${maskEmail(inv.contact_email)} failed: ${result.kind}`);
  } catch (err) {
    console.error("[supplier-help] Reply email failed:", err instanceof Error ? err.message : "unknown error");
  }
  await db.from("supplier_questions").update({ reply_emailed: emailed }).eq("id", id);
  return { ok: true, emailed };
}

// ---- FAQ -----------------------------------------------------------------------

export const FaqBody = z.strictObject({
  question: z.string().trim().min(1).max(500),
  answer: z.string().trim().min(1).max(4000),
});

export async function listFaq(): Promise<FaqRow[]> {
  const { data, error } = await createAdminClient()
    .from("supplier_faq")
    .select("id, question, answer, updated_at")
    .order("created_at")
    .overrideTypes<{ id: string; question: string; answer: string; updated_at: string }[], { merge: false }>();
  if (error) throw new Error(`Reading the facts failed: ${error.message}`);
  return data.map((r) => ({ id: r.id, question: r.question, answer: r.answer, updatedAt: r.updated_at }));
}

export async function saveFaq(id: string | null, body: z.infer<typeof FaqBody>, by: string): Promise<string | null> {
  const db = createAdminClient();
  const row = { question: body.question, answer: body.answer, updated_at: new Date().toISOString(), updated_by: by };
  const { error } = id ? await db.from("supplier_faq").update(row).eq("id", id) : await db.from("supplier_faq").insert(row);
  return error ? error.message : null;
}

export async function deleteFaq(id: string): Promise<string | null> {
  const { error } = await createAdminClient().from("supplier_faq").delete().eq("id", id);
  return error ? error.message : null;
}

// ---- settings, budgets, spend --------------------------------------------------

const usd = z.number().min(0).max(100_000);

export const SettingsBody = z.strictObject({
  aiEnabled: z.boolean(),
  documentReadingEnabled: z.boolean(),
  notifyEmails: z.array(z.email().max(254)).max(20),
  supplierDailyQuestions: z.number().int().min(1).max(1000),
  supplierTotalQuestions: z.number().int().min(1).max(10_000),
  maxQuestionChars: z.number().int().min(50).max(5000),
  supplierTotalUsd: usd,
  hotelMonthlyUsd: usd,
  overallMonthlyUsd: usd,
  inputUsdPerMillion: usd.nullable(),
  outputUsdPerMillion: usd.nullable(),
});

export async function readSettings(): Promise<HelpSettings> {
  return new SupabaseHelpStore(createAdminClient()).settings();
}

export async function saveSettings(s: z.infer<typeof SettingsBody>, by: string): Promise<string | null> {
  const { error } = await createAdminClient()
    .from("supplier_help_settings")
    .upsert({
      id: 1,
      ai_enabled: s.aiEnabled,
      document_reading_enabled: s.documentReadingEnabled,
      notify_emails: [...new Set(s.notifyEmails.map((e) => e.toLowerCase()))],
      supplier_daily_questions: s.supplierDailyQuestions,
      supplier_total_questions: s.supplierTotalQuestions,
      max_question_chars: s.maxQuestionChars,
      supplier_total_usd: s.supplierTotalUsd,
      hotel_monthly_usd: s.hotelMonthlyUsd,
      overall_monthly_usd: s.overallMonthlyUsd,
      input_usd_per_million: s.inputUsdPerMillion,
      output_usd_per_million: s.outputUsdPerMillion,
      updated_at: new Date().toISOString(),
      updated_by: by,
    });
  return error ? error.message : null;
}

export const BudgetBody = z.strictObject({
  hotelId: z.string().trim().regex(/^[\w-]{1,64}$/),
  monthlyUsd: usd.nullable(),
});

/** Sets a hotel's own monthly budget, or removes it (null) so the default applies. */
export async function saveBudget(hotelId: string, monthlyUsd: number | null): Promise<string | null> {
  const db = createAdminClient();
  const { error } =
    monthlyUsd === null
      ? await db.from("supplier_help_budgets").delete().eq("client_id", hotelId)
      : await db
          .from("supplier_help_budgets")
          .upsert({ client_id: hotelId, monthly_usd: monthlyUsd, updated_at: new Date().toISOString() });
  return error ? error.message : null;
}

const SpendRows = z.array(
  z.object({
    client_id: z.string().nullable(),
    questions: z.union([z.number(), z.string()]),
    ai_questions: z.union([z.number(), z.string()]),
    documents_read: z.union([z.number(), z.string()]),
    cost_usd: z.union([z.number(), z.string()]),
  }),
);

export async function spendThisMonth(now = new Date()): Promise<HotelSpend[]> {
  const db = createAdminClient();
  const [spend, budgets] = await Promise.all([
    db
      .rpc("supplier_help_spend", { p_month_start: monthStart(now).toISOString() })
      .overrideTypes<unknown, { merge: false }>(),
    db.from("supplier_help_budgets").select("client_id, monthly_usd").overrideTypes<{ client_id: string; monthly_usd: number | string }[], { merge: false }>(),
  ]);
  if (spend.error) throw new Error(`Reading spend failed: ${spend.error.message}`);
  if (budgets.error) throw new Error(`Reading budgets failed: ${budgets.error.message}`);
  const budgetOf = new Map(budgets.data.map((b) => [b.client_id, Number(b.monthly_usd)]));
  const rows: HotelSpend[] = SpendRows.parse(spend.data).map((s) => ({
    hotelId: s.client_id,
    questions: Number(s.questions),
    aiQuestions: Number(s.ai_questions),
    documentsRead: Number(s.documents_read),
    costUsd: Number(s.cost_usd),
    budgetUsd: s.client_id ? (budgetOf.get(s.client_id) ?? null) : null,
  }));
  // Hotels with their own budget but no AI use yet still show.
  for (const [hotelId, budgetUsd] of budgetOf) {
    if (!rows.some((r) => r.hotelId === hotelId)) rows.push({ hotelId, questions: 0, aiQuestions: 0, documentsRead: 0, costUsd: 0, budgetUsd });
  }
  return rows;
}

/** Questions asked more than once that the chat couldn't answer: candidates for new facts. */
export async function faqSuggestions(now = new Date()): Promise<Suggestion[]> {
  const since = new Date(now.getTime() - 90 * 24 * 3_600_000).toISOString();
  const { data, error } = await createAdminClient()
    .from("supplier_questions")
    .select("question, question_hash, client_id")
    .or("status.eq.open,source.eq.team,reply_kind.in.(offer,declined)")
    .gte("created_at", since)
    .limit(2000)
    .overrideTypes<{ question: string; question_hash: string; client_id: string | null }[], { merge: false }>();
  if (error) throw new Error(`Reading suggestions failed: ${error.message}`);
  const groups = new Map<string, Suggestion>();
  for (const row of data) {
    const group = groups.get(row.question_hash) ?? { question: row.question, count: 0, hotelIds: [] };
    group.count += 1;
    if (!group.hotelIds.includes(row.client_id)) group.hotelIds.push(row.client_id);
    groups.set(row.question_hash, group);
  }
  return [...groups.values()].filter((g) => g.count >= 2).sort((a, b) => b.count - a.count);
}
