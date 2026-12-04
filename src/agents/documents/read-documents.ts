/**
 * Reads a supplier's uploaded documents and gathers the answers they give.
 * No Next.js or Supabase code: storage and records come in as interfaces,
 * so tests run it with fakes and no network.
 *
 * A file already read with the current instructions isn't read again (no
 * new cost); a failed read is tried again next time, up to MAX_FAILED_READS.
 * When the AI budget is used up, only files read before give answers.
 */
import type { Proposal } from "@/lib/assessment/autofill";
import type { AiAttempt, AiExecutor } from "../list/ai/task";
import { READ_DOCUMENT_PROMPT_VERSION } from "./prompts";
import { combine, proposalsFrom, readDocumentTask, wrongKind, type ReadKind } from "./read-document";

export interface DocumentToRead {
  id: string;
  name: string;
  kind: ReadKind;
}

export type ReadStatus = "ok" | "wrong_kind" | "failed";

/** A file whose reads failed this often (same instructions) isn't sent to the AI again. */
export const MAX_FAILED_READS = 2;

export interface EarlierRead {
  /** The latest read's result. */
  status: ReadStatus;
  proposals: Proposal[];
  /** How many reads of the file failed. */
  failedReads: number;
}

export interface ReadRecord {
  documentId: string;
  kind: ReadKind;
  status: ReadStatus;
  proposals: Proposal[];
  error: string | null;
  executor: string;
  provider: string;
  model: string | null;
  promptVersion: string;
  attempts: AiAttempt[];
}

export interface ReadStore {
  /** Each file's reads with these instructions. */
  latest(documentIds: readonly string[], promptVersion: string): Promise<Map<string, EarlierRead>>;
  save(record: ReadRecord): Promise<void>;
}

export interface FileLoader {
  /** The file's bytes, or null if it can't be loaded. */
  load(documentId: string): Promise<Uint8Array | null>;
}

export interface ReadDeps {
  executor: AiExecutor;
  store: ReadStore;
  files: FileLoader;
  now: Date;
  /** Files read at the same time. */
  concurrency: number;
  /** False when the AI budget is used up: no new reads. */
  aiAllowed: boolean;
}

export interface ReadOutcome {
  /** Answers to apply, in order. */
  proposals: Proposal[];
  /** One plain sentence per file that gave nothing, for the supplier. */
  notes: string[];
}

const MEDIA: Record<string, string> = {
  pdf: "application/pdf",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  heic: "image/heic",
  heif: "image/heif",
};

/** The media type the AI is sent, or null for files it can't read (Word, Excel). */
export function mediaTypeOf(name: string): string | null {
  const dot = name.lastIndexOf(".");
  return dot < 0 ? null : (MEDIA[name.slice(dot + 1).toLowerCase()] ?? null);
}

const KIND_NAME: Record<ReadKind, string> = { gst: "a GST certificate", udyam: "a Udyam certificate", certificates: "a certificate" };

/** "paused": not read because the AI budget is used up. */
type FileResult = ReadStatus | "paused";

function noteFor(doc: DocumentToRead, status: FileResult): string | null {
  if (status === "paused") return `"${doc.name}" wasn't read: reading documents is paused for now. Please fill in its answers yourself.`;
  if (status === "wrong_kind") return `"${doc.name}" doesn't look like ${KIND_NAME[doc.kind]}.`;
  if (status === "failed") {
    return mediaTypeOf(doc.name) ? `"${doc.name}" couldn't be read clearly.` : `"${doc.name}" can't be read: we read PDFs and photos.`;
  }
  return null;
}

async function readOne(doc: DocumentToRead, deps: ReadDeps): Promise<{ status: ReadStatus; proposals: Proposal[] }> {
  const mimeType = mediaTypeOf(doc.name);
  const bytes = mimeType ? await deps.files.load(doc.id) : null;
  if (!mimeType || !bytes) return { status: "failed", proposals: [] };

  const result = await deps.executor.run(readDocumentTask({ kind: doc.kind, file: { mimeType, data: bytes }, now: deps.now }));
  const base = {
    documentId: doc.id,
    kind: doc.kind,
    executor: result.executor,
    provider: result.provider,
    promptVersion: READ_DOCUMENT_PROMPT_VERSION,
    attempts: result.attempts,
  };
  if (!result.ok) {
    await deps.store.save({ ...base, status: "failed", proposals: [], error: `${result.error}: ${result.message}`, model: null });
    return { status: "failed", proposals: [] };
  }
  const status: ReadStatus = wrongKind(doc.kind, result.output) ? "wrong_kind" : "ok";
  const proposals = proposalsFrom(doc.kind, result.output, { id: doc.id, name: doc.name }, deps.now);
  await deps.store.save({ ...base, status, proposals, error: null, model: result.model });
  return { status, proposals };
}

export async function readDocuments(docs: readonly DocumentToRead[], deps: ReadDeps): Promise<ReadOutcome> {
  const known = await deps.store.latest(
    docs.map((d) => d.id),
    READ_DOCUMENT_PROMPT_VERSION,
  );
  const results: { doc: DocumentToRead; status: FileResult; proposals: Proposal[] }[] = [];
  const queue = [...docs];

  async function worker() {
    for (let doc = queue.shift(); doc; doc = queue.shift()) {
      const earlier = known.get(doc.id);
      if (earlier && (earlier.status !== "failed" || earlier.failedReads >= MAX_FAILED_READS)) {
        results.push({ doc, status: earlier.status, proposals: earlier.proposals });
      } else if (!deps.aiAllowed) {
        results.push({ doc, status: "paused", proposals: [] });
      } else {
        results.push({ doc, ...(await readOne(doc, deps)) });
      }
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, Math.min(deps.concurrency, docs.length)) }, worker));

  // Same order every time, whatever finished first.
  results.sort((a, b) => docs.indexOf(a.doc) - docs.indexOf(b.doc));
  return {
    proposals: combine(results.map((r) => ({ kind: r.doc.kind, proposals: r.proposals }))),
    notes: results.map((r) => noteFor(r.doc, r.status)).filter((n): n is string => n !== null),
  };
}
