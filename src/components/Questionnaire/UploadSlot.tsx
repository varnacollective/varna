"use client";

import { useId, useState } from "react";
import { AlertCircle, FileText, Loader2, Trash2, Upload } from "lucide-react";
import { MAX_FILE_BYTES, MAX_VIDEO_BYTES, limitLabel, sizeLabel } from "@/lib/supplier-uploads/rules";
import { uploadFile } from "@/components/invitation/upload-file";
import { ConfirmDialog } from "./ConfirmDialog";
import { FileLink } from "./FileLink";
import type { PartnerDocument } from "@/components/invitation/types";

const DOCUMENT_TYPES = ".pdf,.jpg,.jpeg,.png,.webp,.heic,.heif,.docx,.xlsx,.csv";

interface Props {
  slug: string;
  /** Files with any of these refs show here; new files are saved with the first. */
  refs: readonly string[];
  /** Read out with the upload button, e.g. the document's name. */
  label: string;
  documents: PartnerDocument[];
  onDocumentsChange: (docs: PartnerDocument[]) => void;
  accept?: string;
  /** Called with the new files after they're uploaded. */
  onUploaded?: (added: PartnerDocument[]) => void;
  /** Called after a file is removed; may return a note to show, e.g. answers cleared with it. */
  onRemoved?: (doc: PartnerDocument) => string | null;
  /** What else removing a file does, for the confirmation (e.g. answers it filled). */
  removalWarning?: (doc: PartnerDocument) => string | null;
}

/** A compact upload: an "Add files" button, progress, and the uploaded files with Remove. */
export function UploadSlot({ slug, refs, label, documents, onDocumentsChange, accept = DOCUMENT_TYPES, onUploaded, onRemoved, removalWarning }: Props) {
  const inputId = useId();
  const [progress, setProgress] = useState<{ name: string; fraction: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<PartnerDocument | null>(null);
  const forVideo = accept.startsWith("video");
  const files = documents.filter((d) => d.question_ref != null && refs.includes(d.question_ref));
  const ref = refs[0] ?? "";

  async function upload(list: FileList | null) {
    const chosen = Array.from(list ?? []);
    if (chosen.length === 0) return;
    setError(null);
    setNote(null);
    const added: PartnerDocument[] = [];
    const errors: string[] = [];
    for (const file of chosen) {
      setProgress({ name: file.name, fraction: 0 });
      try {
        added.push(await uploadFile(slug, ref, file, (fraction) => setProgress({ name: file.name, fraction })));
      } catch (err) {
        errors.push(err instanceof Error ? err.message : `"${file.name}" couldn't be uploaded.`);
      }
    }
    setProgress(null);
    if (added.length > 0) {
      onDocumentsChange([...documents, ...added]);
      onUploaded?.(added);
    }
    if (errors.length > 0) setError(errors.join(" "));
  }

  async function remove(doc: PartnerDocument) {
    setRemoving(doc.id);
    setError(null);
    setNote(null);
    try {
      const res = await fetch(`/api/invitation/${encodeURIComponent(slug)}/upload?documentId=${encodeURIComponent(doc.id)}`, { method: "DELETE" });
      if (!res.ok) throw new Error();
      onDocumentsChange(documents.filter((d) => d.id !== doc.id));
      setNote(onRemoved?.(doc) ?? null);
    } catch {
      setError(`"${doc.file_name}" couldn't be removed. Please try again.`);
    } finally {
      setRemoving(null);
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <input
          id={inputId}
          type="file"
          multiple={!forVideo}
          accept={accept}
          disabled={progress !== null}
          className="peer sr-only"
          onChange={(e) => {
            void upload(e.target.files);
            e.target.value = "";
          }}
        />
        <label
          htmlFor={inputId}
          className="inv-btn-secondary cursor-pointer !py-2 !text-[14px] peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[#9A4A2E] peer-disabled:cursor-not-allowed peer-disabled:opacity-50"
        >
          {progress ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Upload className="h-4 w-4" aria-hidden="true" />}
          {files.length > 0 ? "Add more" : "Upload"}
          <span className="sr-only">: {label}</span>
        </label>
        <span className="text-[12px] text-[#9A8E84]">
          {forVideo ? `Up to ${limitLabel(MAX_VIDEO_BYTES)}` : `PDF, photo, Word or Excel · up to ${limitLabel(MAX_FILE_BYTES)} each`}
        </span>
      </div>

      {progress && (
        <div aria-live="polite" className="space-y-1">
          <p className="truncate text-[13px] text-[#4A433D]">
            Uploading {progress.name} · {Math.round(progress.fraction * 100)}%
          </p>
          <div
            role="progressbar"
            aria-label={`Uploading ${progress.name}`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(progress.fraction * 100)}
            className="h-1.5 w-full overflow-hidden rounded-full bg-[#E7DFD3]"
          >
            <div className="h-full rounded-full bg-[#9A4A2E] transition-[width]" style={{ width: `${String(Math.max(2, Math.round(progress.fraction * 100)))}%` }} />
          </div>
        </div>
      )}

      <p aria-live="polite" className="text-[13px] text-[#4A433D] empty:hidden">
        {note}
      </p>

      {error && (
        <p role="alert" className="flex items-start gap-2 rounded-lg bg-[#FEE2E2] px-3 py-2 text-[13px] text-[#B42318]">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          {error}
        </p>
      )}

      {files.length > 0 && (
        <ul className="space-y-1.5">
          {files.map((doc) => (
            <li key={doc.id} className="flex items-center gap-2 rounded-lg border border-[#E7DFD3] bg-white px-3 py-2 text-[14px]">
              <FileText className="h-4 w-4 shrink-0 text-[#9A4A2E]" aria-hidden="true" />
              <FileLink slug={slug} doc={doc} className="min-w-0 flex-1 text-[#1E1A16]" />
              {doc.file_size ? <span className="shrink-0 text-[12px] text-[#9A8E84]">{sizeLabel(doc.file_size)}</span> : null}
              <button
                type="button"
                onClick={() => setConfirming(doc)}
                disabled={removing === doc.id}
                className="shrink-0 rounded p-1.5 text-[#9A8E84] hover:text-[#C0392B] focus-visible:outline-2 focus-visible:outline-[#9A4A2E] disabled:opacity-50"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                <span className="sr-only">Remove {doc.file_name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog
        title={confirming ? `Remove ${confirming.file_name}?` : null}
        message={confirming ? removalWarning?.(confirming) : null}
        onCancel={() => setConfirming(null)}
        onConfirm={() => {
          const doc = confirming;
          setConfirming(null);
          if (doc) void remove(doc);
        }}
      />
    </div>
  );
}
