import "server-only";
import { z } from "zod/v4";
import { examineDocumentTask, ExaminedDocument, type ExamineAnswer } from "@/agents/documents/examine-document";
import { EXAMINE_DOCUMENT_PROMPT_VERSION } from "@/agents/documents/examine-prompt";
import { mediaTypeOf } from "@/agents/documents/read-documents";
import type { AiAttempt, AiExecutor, AiResult } from "@/agents/list/ai/task";
import { judgeIndicatorsTask, judgeSources, JudgeAnswer } from "@/agents/scoring/judge-indicators";
import type { Answers } from "@/lib/assessment/questions";
import { documentExecutor, readCostUsd } from "@/lib/document-reads/server";
import { assemble, ScoringEdits, toScoringInputs, type Assembled } from "@/lib/scoring/assemble";
import { FRAMEWORK_VERSION } from "@/lib/scoring/framework";
import type { ExaminedFile } from "@/lib/scoring/register";
import { RegistryResult, type RegistryKind, type RegistryOutcome, manualResult } from "@/lib/scoring/registry";
import { helpStore } from "@/lib/supplier-help/config";
import { BUCKET } from "@/lib/supplier-uploads/rules";
import { createAdminClient } from "@/utils/supabase/admin";

/**
 * Score reviews in the database: listing submitted assessments, running the
 * AI on one (document exams, then judgements), and saving the reviewer's
 * registry checks, edits and approval. Assembling the review is code
 * (`src/lib/scoring/assemble.ts`).
 */

type Db = ReturnType<typeof createAdminClient>;
type Outcome<T> = { ok: true; value: T } | { ok: false; status: number; error: string };

const SUBMITTED = ["submitted", "registration_completed"] as const;
/** Production video and workspace photos aren't documents to grade. */
const NOT_DOCUMENTS = /^6\.(9|10)\b/;
const MAX_FILES = 30;
const CONCURRENCY = 4;

export const RUN_STATUSES = ["running", "ready", "failed", "approved"] as const;
export type RunStatus = (typeof RUN_STATUSES)[number];

// ---- rows ----------------------------------------------------------------------------

const Exam = z.object({ documentId: z.string(), fileId: z.string(), fileName: z.string(), promptVersion: z.string(), documents: z.array(ExaminedDocument).nullable() });
type Exam = z.infer<typeof Exam>;

const RunRow = z.object({
  id: z.string(),
  invitation_id: z.string(),
  client_id: z.string().nullable(),
  status: z.enum(RUN_STATUSES),
  framework_version: z.string(),
  exams: z.array(Exam),
  judgement: z.unknown(),
  cost_usd: z.coerce.number(),
  error: z.string().nullable(),
  registry_results: z.array(RegistryResult),
  edits: z.unknown(),
  ai_runs: z.unknown(),
  approval_note: z.string().nullable(),
  approved_by: z.string().nullable(),
  approved_at: z.string().nullable(),
  created_by: z.string(),
  created_at: z.string(),
});
type RunRow = z.infer<typeof RunRow>;
const RUN_COLUMNS = "id, invitation_id, client_id, status, framework_version, exams, judgement, cost_usd, error, registry_results, edits, ai_runs, approval_note, approved_by, approved_at, created_by, created_at";

const InvitationRow = z.object({ id: z.string(), enterprise_name: z.string(), brand_name: z.string().nullable(), client_id: z.string().nullable(), status: z.string() });

// ---- list ------------------------------------------------------------------------------

export interface ScoringListItem {
  invitationId: string;
  enterprise: string;
  brand: string | null;
  clientId: string | null;
  submittedAt: string | null;
  run: { id: string; status: RunStatus; createdAt: string; approvedAt: string | null } | null;
}

/** Submitted assessments, newest first, with their latest scoring run. */
export async function listForScoring(): Promise<ScoringListItem[]> {
  const db = createAdminClient();
  const { data, error } = await db
    .from("partner_invitations")
    .select("id, enterprise_name, brand_name, client_id, status")
    .in("status", [...SUBMITTED])
    .order("created_at", { ascending: false })
    .limit(500);
  if (error) throw new Error(`Reading invitations failed: ${error.message}`);
  const found = z.array(InvitationRow).parse(data);
  if (found.length === 0) return [];

  // When each was submitted: the latest submitted response.
  const { data: responses, error: responseError } = await db
    .from("partner_form_responses")
    .select("invitation_id, submitted_at")
    .in("invitation_id", found.map((i) => i.id))
    .eq("status", "submitted");
  if (responseError) throw new Error(`Reading responses failed: ${responseError.message}`);
  const submitted = new Map<string, string>();
  for (const r of z.array(z.object({ invitation_id: z.string(), submitted_at: z.string().nullable() })).parse(responses)) {
    const earlier = submitted.get(r.invitation_id);
    if (r.submitted_at && (!earlier || r.submitted_at > earlier)) submitted.set(r.invitation_id, r.submitted_at);
  }
  const invitations = found
    .map((i) => ({ ...i, submitted_at: submitted.get(i.id) ?? null }))
    .sort((a, b) => (b.submitted_at ?? "").localeCompare(a.submitted_at ?? ""));

  const { data: runs, error: runError } = await db
    .from("scoring_runs")
    .select("id, invitation_id, status, created_at, approved_at")
    .in("invitation_id", invitations.map((i) => i.id))
    .order("created_at", { ascending: false });
  if (runError) throw new Error(`Reading scoring runs failed: ${runError.message}`);
  const latest = new Map<string, ScoringListItem["run"]>();
  for (const r of z.array(z.object({ id: z.string(), invitation_id: z.string(), status: z.enum(RUN_STATUSES), created_at: z.string(), approved_at: z.string().nullable() })).parse(runs)) {
    if (!latest.has(r.invitation_id)) latest.set(r.invitation_id, { id: r.id, status: r.status, createdAt: r.created_at, approvedAt: r.approved_at });
  }
  return invitations.map((i) => ({
    invitationId: i.id,
    enterprise: i.enterprise_name,
    brand: i.brand_name,
    clientId: i.client_id,
    submittedAt: i.submitted_at,
    run: latest.get(i.id) ?? null,
  }));
}

// ---- running the AI ---------------------------------------------------------------------

async function submittedAnswers(db: Db, invitationId: string): Promise<Answers | null> {
  const { data, error } = await db
    .from("partner_form_responses")
    .select("answers")
    .eq("invitation_id", invitationId)
    .eq("status", "submitted")
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`Reading answers failed: ${error.message}`);
  const parsed = z.object({ answers: z.record(z.string(), z.unknown()) }).safeParse(data);
  return parsed.success ? parsed.data.answers : null;
}

interface AiRecord {
  type: string;
  promptVersion: string;
  fileName: string | null;
  ok: boolean;
  executor: string;
  provider: string;
  model: string | null;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  attempts: AiAttempt[];
  error: string | null;
}

function record<T>(result: AiResult<T>, fileName: string | null, cost: (a: readonly AiAttempt[]) => number): AiRecord {
  return {
    type: result.taskType,
    promptVersion: result.promptVersion,
    fileName,
    ok: result.ok,
    executor: result.executor,
    provider: result.provider,
    model: result.ok ? result.model : null,
    inputTokens: result.attempts.reduce((n, a) => n + a.inputTokens, 0),
    outputTokens: result.attempts.reduce((n, a) => n + a.outputTokens, 0),
    costUsd: cost(result.attempts),
    attempts: result.attempts,
    error: result.ok ? null : result.message,
  };
}

async function inPool<T, R>(items: readonly T[], size: number, work: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await work(items[i] as T);
    }
  };
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, worker));
  return out;
}

const DocRow = z.object({ id: z.string(), file_name: z.string(), file_path: z.string(), question_ref: z.string().nullable(), storage_bucket: z.string().nullable() });

/**
 * Scores a submitted assessment: examines each uploaded document (reusing
 * an earlier exam of the same file with the same instructions), then makes
 * the judgements. Saves everything, including failures, on a new run.
 */
export async function startRun(invitationId: string, by: string): Promise<Outcome<{ runId: string }>> {
  const db = createAdminClient();
  const { data: inv, error: invError } = await db.from("partner_invitations").select("id, enterprise_name, brand_name, client_id, status").eq("id", invitationId).maybeSingle();
  const invitation = InvitationRow.safeParse(inv);
  if (invError || !invitation.success) return { ok: false, status: 404, error: "Assessment not found." };
  if (!(SUBMITTED as readonly string[]).includes(invitation.data.status)) return { ok: false, status: 409, error: "This assessment isn't submitted yet." };
  const answers = await submittedAnswers(db, invitationId);
  if (!answers) return { ok: false, status: 409, error: "No submitted answers found." };

  const executor: AiExecutor | null = documentExecutor();
  const model = process.env.GEMINI_VISION_MODEL?.trim() || process.env.GEMINI_MODEL?.trim() || "";
  if (!executor) return { ok: false, status: 503, error: "The AI isn't set up on the server (GEMINI_API_KEY and a model)." };
  const settings = await helpStore().settings();
  const cost = (attempts: readonly AiAttempt[]) => readCostUsd(attempts, model, settings) ?? 0;

  const { data: created, error: createError } = await db
    .from("scoring_runs")
    .insert({ invitation_id: invitationId, client_id: invitation.data.client_id, status: "running", framework_version: FRAMEWORK_VERSION, created_by: by })
    .select("id")
    .single<{ id: string }>();
  if (createError) return { ok: false, status: 500, error: "Couldn't start the scoring run." };
  const runId = created.id;

  const aiRuns: AiRecord[] = [];
  try {
    const { data: docData, error: docError } = await db
      .from("partner_documents")
      .select("id, file_name, file_path, question_ref, storage_bucket")
      .eq("invitation_id", invitationId)
      .order("uploaded_at", { ascending: true });
    if (docError) throw new Error(`Reading documents failed: ${docError.message}`);
    const docs = z.array(DocRow).parse(docData).filter((d) => !NOT_DOCUMENTS.test(d.question_ref ?? "")).slice(0, MAX_FILES);

    const earlier = await earlierExams(db, invitationId, runId);
    const exams = await inPool(docs, CONCURRENCY, async (doc): Promise<Exam> => {
      const reuse = earlier.get(doc.id);
      if (reuse) return reuse;
      const base = { documentId: doc.id, fileId: doc.id, fileName: doc.file_name, promptVersion: EXAMINE_DOCUMENT_PROMPT_VERSION };
      const mimeType = mediaTypeOf(doc.file_name);
      if (!mimeType) return { ...base, documents: null };
      const { data: blob, error: loadError } = await db.storage.from(doc.storage_bucket || BUCKET).download(doc.file_path);
      if (loadError) return { ...base, documents: null };
      const result = await executor.run<ExamineAnswer>(examineDocumentTask({ mimeType, data: new Uint8Array(await blob.arrayBuffer()) }));
      aiRuns.push(record(result, doc.file_name, cost));
      return { ...base, documents: result.ok ? result.output.documents : null };
    });

    const sources = judgeSources(answers, exams);
    const judged = await executor.run<JudgeAnswer>(judgeIndicatorsTask(sources));
    aiRuns.push(record(judged, null, cost));

    const { error: saveError } = await db
      .from("scoring_runs")
      .update({
        status: "ready",
        exams,
        judgement: judged.ok ? judged.output : null,
        ai_runs: aiRuns,
        cost_usd: aiRuns.reduce((s, r) => s + r.costUsd, 0),
        error: judged.ok ? null : `AI judgements failed: ${judged.message}`,
        updated_at: new Date().toISOString(),
      })
      .eq("id", runId);
    if (saveError) throw new Error(`Saving the run failed: ${saveError.message}`);
    console.info(JSON.stringify({ event: "scoring_run_ready", runId, invitationId, files: exams.length, aiTasks: aiRuns.length }));
    return { ok: true, value: { runId } };
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    console.error(JSON.stringify({ event: "scoring_run_failed", runId, invitationId, error: message }));
    await db.from("scoring_runs").update({ status: "failed", error: message, ai_runs: aiRuns, updated_at: new Date().toISOString() }).eq("id", runId);
    return { ok: false, status: 500, error: "Scoring failed. Open the run to see why, or try again." };
  }
}

/** Exams from this invitation's earlier runs, by document, with today's instructions only. */
async function earlierExams(db: Db, invitationId: string, exceptRun: string): Promise<Map<string, Exam>> {
  const { data, error } = await db.from("scoring_runs").select("id, exams").eq("invitation_id", invitationId).neq("id", exceptRun).order("created_at", { ascending: false }).limit(5);
  const found = new Map<string, Exam>();
  if (error) return found;
  for (const run of z.array(z.object({ exams: z.array(Exam) })).catch([]).parse(data)) {
    for (const exam of run.exams) {
      if (exam.promptVersion === EXAMINE_DOCUMENT_PROMPT_VERSION && exam.documents !== null && !found.has(exam.documentId)) found.set(exam.documentId, exam);
    }
  }
  return found;
}

// ---- the review --------------------------------------------------------------------------

export interface Review {
  run: Omit<RunRow, "exams" | "judgement" | "edits" | "registry_results" | "ai_runs">;
  enterprise: string;
  brand: string | null;
  answers: Answers;
  edits: ScoringEdits;
  registryResults: RegistryResult[];
  assembled: Assembled;
  /** What the AI read from each file, with its quotes. */
  exams: ExaminedFile[];
  /** Every uploaded file and the slot it was uploaded to. */
  files: { id: string; fileName: string; questionRef: string | null }[];
  aiRuns: Pick<AiRecord, "type" | "fileName" | "ok" | "model" | "costUsd" | "error">[];
}

async function loadRun(db: Db, runId: string): Promise<RunRow | null> {
  const { data, error } = await db.from("scoring_runs").select(RUN_COLUMNS).eq("id", runId).maybeSingle();
  if (error || !data) return null;
  return RunRow.parse(data);
}

export async function loadReview(runId: string, now: Date): Promise<Review | null> {
  const db = createAdminClient();
  const run = await loadRun(db, runId);
  if (!run) return null;
  const [answers, inv, uploaded] = await Promise.all([
    submittedAnswers(db, run.invitation_id),
    db.from("partner_invitations").select("id, enterprise_name, brand_name, client_id, status").eq("id", run.invitation_id).maybeSingle(),
    db.from("partner_documents").select("id, file_name, question_ref").eq("invitation_id", run.invitation_id).order("uploaded_at", { ascending: true }),
  ]);
  const files = z.array(z.object({ id: z.string(), file_name: z.string(), question_ref: z.string().nullable() })).catch([]).parse(uploaded.data);
  const invitation = InvitationRow.safeParse(inv.data);
  const judgement = JudgeAnswer.safeParse(run.judgement);
  const edits = ScoringEdits.safeParse(run.edits);
  const exams: ExaminedFile[] = run.exams.map((e) => ({ fileId: e.fileId, fileName: e.fileName, documents: e.documents }));
  const answersOrEmpty = answers ?? {};
  const aiRuns = z.array(z.object({ type: z.string(), fileName: z.string().nullable(), ok: z.boolean(), model: z.string().nullable(), costUsd: z.number(), error: z.string().nullable() })).safeParse(run.ai_runs);
  const meta = { id: run.id, invitation_id: run.invitation_id, client_id: run.client_id, status: run.status, framework_version: run.framework_version, cost_usd: run.cost_usd, error: run.error, approval_note: run.approval_note, approved_by: run.approved_by, approved_at: run.approved_at, created_by: run.created_by, created_at: run.created_at };
  return {
    run: meta,
    enterprise: invitation.success ? invitation.data.enterprise_name : "Unknown supplier",
    brand: invitation.success ? invitation.data.brand_name : null,
    answers: answersOrEmpty,
    edits: edits.success ? edits.data : {},
    registryResults: run.registry_results,
    assembled: assemble({
      answers: answersOrEmpty,
      exams,
      judgement: judgement.success ? judgement.data : null,
      registryResults: run.registry_results,
      edits: edits.success ? edits.data : {},
      now,
    }),
    exams,
    files: files.map((f) => ({ id: f.id, fileName: f.file_name, questionRef: f.question_ref })),
    aiRuns: aiRuns.success ? aiRuns.data : [],
  };
}

const editable = (run: RunRow): Outcome<null> =>
  run.status === "ready" ? { ok: true, value: null } : { ok: false, status: 409, error: run.status === "approved" ? "This score is approved: start a new run to change it." : "This run isn't ready." };

/** A reviewer's check of one number on the government's public search. */
export async function saveRegistryCheck(runId: string, check: { kind: RegistryKind; number: string; outcome: RegistryOutcome; note: string | null }, by: string): Promise<Outcome<null>> {
  const db = createAdminClient();
  const run = await loadRun(db, runId);
  if (!run) return { ok: false, status: 404, error: "Run not found." };
  const allowed = editable(run);
  if (!allowed.ok) return allowed;
  const review = await loadReview(runId, new Date());
  const lookup = review?.assembled.lookups.find((l) => l.kind === check.kind && l.number === check.number);
  if (!lookup) return { ok: false, status: 400, error: "That number isn't one of this supplier's." };
  const results = [...run.registry_results, manualResult(lookup, check.outcome, by, check.note, new Date())];
  const { error } = await db.from("scoring_runs").update({ registry_results: results, updated_at: new Date().toISOString() }).eq("id", runId);
  return error ? { ok: false, status: 500, error: "Couldn't save the check." } : { ok: true, value: null };
}

export async function saveEdits(runId: string, edits: ScoringEdits): Promise<Outcome<null>> {
  const db = createAdminClient();
  const run = await loadRun(db, runId);
  if (!run) return { ok: false, status: 404, error: "Run not found." };
  const allowed = editable(run);
  if (!allowed.ok) return allowed;
  const { error } = await db.from("scoring_runs").update({ edits, updated_at: new Date().toISOString() }).eq("id", runId);
  return error ? { ok: false, status: 500, error: "Couldn't save the changes." } : { ok: true, value: null };
}

/**
 * Approves the score as it stands. Unchecked registration numbers and hard
 * stops are warnings, not blocks: the reviewer decides, and the approval
 * records what was still open.
 */
export async function approveRun(runId: string, note: string, by: string): Promise<Outcome<null>> {
  const db = createAdminClient();
  const run = await loadRun(db, runId);
  if (!run) return { ok: false, status: 404, error: "Run not found." };
  const allowed = editable(run);
  if (!allowed.ok) return allowed;
  const review = await loadReview(runId, new Date());
  if (!review) return { ok: false, status: 404, error: "Run not found." };
  const { assembled } = review;
  const inputs = toScoringInputs(assembled.inputs);
  if (!inputs.ok || !assembled.score) return { ok: false, status: 400, error: `The inputs aren't complete: ${(inputs.ok ? [] : inputs.problems).join(" ")}` };
  const checked = new Set(run.registry_results.map((r) => `${r.kind}:${r.number}`));
  const unchecked = assembled.lookups.filter((l) => !checked.has(`${l.kind}:${l.number}`)).length;
  const open = [
    ...(unchecked > 0 ? [`${String(unchecked)} registration number(s) not checked on the government portals.`] : []),
    ...(assembled.hardStops.length > 0 ? [`${String(assembled.hardStops.length)} hard stop(s) open.`] : []),
  ];
  const approvalNote = [note.trim(), open.length > 0 ? `Approved with: ${open.join(" ")}` : ""].filter(Boolean).join("\n") || null;

  const at = new Date().toISOString();
  const { error } = await db
    .from("scoring_runs")
    .update({ status: "approved", approved_inputs: inputs.value, approved_score: assembled.score, approval_note: approvalNote, approved_by: by, approved_at: at, updated_at: at })
    .eq("id", runId)
    .eq("status", "ready");
  return error ? { ok: false, status: 500, error: "Couldn't approve." } : { ok: true, value: null };
}

/** A short-lived link to open one of a supplier's files. */
export async function fileLink(documentId: string): Promise<string | null> {
  const db = createAdminClient();
  const { data, error } = await db.from("partner_documents").select("file_path, storage_bucket").eq("id", documentId).maybeSingle<{ file_path: string; storage_bucket: string | null }>();
  if (error || !data) return null;
  const signed = await db.storage.from(data.storage_bucket ?? BUCKET).createSignedUrl(data.file_path, 300);
  return signed.error ? null : signed.data.signedUrl;
}
