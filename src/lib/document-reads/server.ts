import "server-only";
import { z } from "zod/v4";
import { ApiExecutor } from "@/agents/list/ai/api-executor";
import { GeminiProvider, THINKING_LEVELS, type ThinkingLevel } from "@/agents/list/ai/gemini-provider";
import type { AiExecutor } from "@/agents/list/ai/task";
import { readDocuments, type FileLoader, type ReadOutcome, type ReadRecord, type ReadStatus, type ReadStore } from "@/agents/documents/read-documents";
import type { ReadKind } from "@/agents/documents/read-document";
import type { Proposal } from "@/lib/assessment/autofill";
import { allSlots, inSlot } from "@/lib/assessment/documents";
import { BUCKET } from "@/lib/supplier-uploads/rules";
import { createAdminClient } from "@/utils/supabase/admin";

type Db = ReturnType<typeof createAdminClient>;

/** Files read in one go, and at the same time. */
const MAX_FILES = 20;
const CONCURRENCY = 4;

/**
 * The document reader's AI, from the environment (the same model as PDF
 * pages and photos in lists): GEMINI_API_KEY, GEMINI_VISION_MODEL (or
 * GEMINI_MODEL), GEMINI_VISION_THINKING. Null when not set up.
 */
export function documentExecutor(): AiExecutor | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const model = process.env.GEMINI_VISION_MODEL?.trim() || process.env.GEMINI_MODEL?.trim();
  if (!apiKey || !model) return null;
  const level = process.env.GEMINI_VISION_THINKING?.trim();
  const thinking = level && (THINKING_LEVELS as readonly string[]).includes(level) ? (level as ThinkingLevel) : undefined;
  // A supplier is waiting: give up on one file after 90 s rather than hold the page.
  const provider = new GeminiProvider({ apiKey, model, minIntervalMs: 0, timeoutMs: 90_000, maxRetries: 2, ...(thinking ? { thinkingLevel: thinking } : {}) });
  return new ApiExecutor(provider, { maxAttempts: 3 });
}

const Proposals = z.array(
  z.object({
    key: z.string(),
    value: z.union([z.string(), z.array(z.string())]),
    documentId: z.string(),
    documentName: z.string(),
    quote: z.string(),
  }),
);
const LatestRow = z.object({ document_id: z.string(), status: z.enum(["ok", "wrong_kind", "failed"]), proposals: z.unknown() });

/** Reads and records in `supplier_document_reads`, for one invitation. */
class SupabaseReadStore implements ReadStore {
  constructor(
    private readonly db: Db,
    private readonly invitationId: string,
    private readonly clientId: string | null,
  ) {}

  async latest(documentIds: readonly string[], promptVersion: string) {
    const found = new Map<string, { status: ReadStatus; proposals: Proposal[] }>();
    if (documentIds.length === 0) return found;
    const { data, error } = await this.db
      .from("supplier_document_reads")
      .select("document_id, status, proposals")
      .eq("invitation_id", this.invitationId)
      .eq("prompt_version", promptVersion)
      .in("document_id", [...documentIds])
      .order("created_at", { ascending: false });
    if (error) throw new Error(`Loading earlier reads failed: ${error.message}`);
    for (const row of z.array(LatestRow).parse(data)) {
      if (found.has(row.document_id)) continue;
      const proposals = Proposals.safeParse(row.proposals);
      found.set(row.document_id, { status: row.status, proposals: proposals.success ? proposals.data : [] });
    }
    return found;
  }

  async save(record: ReadRecord) {
    const { error } = await this.db.from("supplier_document_reads").insert({
      invitation_id: this.invitationId,
      client_id: this.clientId,
      document_id: record.documentId,
      kind: record.kind,
      status: record.status,
      proposals: record.proposals,
      error: record.error,
      executor: record.executor,
      provider: record.provider,
      model: record.model,
      prompt_version: record.promptVersion,
      input_tokens: record.attempts.reduce((n, a) => n + a.inputTokens, 0),
      output_tokens: record.attempts.reduce((n, a) => n + a.outputTokens, 0),
      attempts: record.attempts,
    });
    // The answers still reach the supplier; the missing record is logged.
    if (error) console.error(JSON.stringify({ event: "document_read_not_saved", invitationId: this.invitationId, documentId: record.documentId, error: error.message }));
  }
}

const DocRow = z.object({ id: z.string(), file_name: z.string(), file_path: z.string(), question_ref: z.string().nullable(), storage_bucket: z.string().nullable() });

export type ReadResult = { ok: true; value: ReadOutcome } | { ok: false; status: number; error: string };

/** Reads the invitation's GST, Udyam and certificate files and returns the answers they give. */
export async function readSupplierDocuments(invitation: { id: string; clientId: string | null; status: string }): Promise<ReadResult> {
  if (invitation.status === "submitted" || invitation.status === "registration_completed") {
    return { ok: false, status: 409, error: "Your assessment is already submitted." };
  }
  const executor = documentExecutor();
  if (!executor) return { ok: false, status: 503, error: "Reading documents isn't available right now. Please answer the questions yourself." };

  const db = createAdminClient();
  const { data, error } = await db
    .from("partner_documents")
    .select("id, file_name, file_path, question_ref, storage_bucket")
    .eq("invitation_id", invitation.id)
    .order("uploaded_at", { ascending: true });
  const rows = z.array(DocRow).safeParse(data);
  if (error || !rows.success) return { ok: false, status: 500, error: "Your documents couldn't be loaded. Please try again." };

  const slots = allSlots().filter((s) => s.read);
  const docs = rows.data
    .map((row) => {
      const kind: ReadKind | undefined = slots.find((s) => inSlot(s, row.question_ref))?.read;
      return kind ? { row, doc: { id: row.id, name: row.file_name, kind } } : null;
    })
    .filter((d) => d !== null)
    .slice(0, MAX_FILES);

  const paths = new Map(docs.map((d) => [d.row.id, { path: d.row.file_path, bucket: d.row.storage_bucket || BUCKET }]));
  const files: FileLoader = {
    async load(documentId) {
      const where = paths.get(documentId);
      if (!where) return null;
      const { data: blob, error: loadError } = await db.storage.from(where.bucket).download(where.path);
      return loadError ? null : new Uint8Array(await blob.arrayBuffer());
    },
  };

  try {
    const outcome = await readDocuments(
      docs.map((d) => d.doc),
      { executor, store: new SupabaseReadStore(db, invitation.id, invitation.clientId), files, now: new Date(), concurrency: CONCURRENCY },
    );
    console.info(JSON.stringify({ event: "documents_read", invitationId: invitation.id, files: docs.length, answers: outcome.proposals.length, notes: outcome.notes.length }));
    return { ok: true, value: outcome };
  } catch (err) {
    console.error(JSON.stringify({ event: "documents_read_failed", invitationId: invitation.id, error: err instanceof Error ? err.message : "unknown" }));
    return { ok: false, status: 500, error: "Reading your documents failed. Please try again, or answer the questions yourself." };
  }
}
