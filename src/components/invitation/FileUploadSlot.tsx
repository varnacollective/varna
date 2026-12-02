"use client";

import React, { useState } from "react";
import { UploadCloud, FileText, CheckCircle2, Trash2, AlertCircle } from "lucide-react";
import { MAX_FILE_BYTES, MAX_VIDEO_BYTES, limitLabel } from "@/lib/supplier-uploads/rules";
import { uploadFile } from "./upload-file";
import { PartnerDocument } from "./types";

interface FileUploadSlotProps {
  slug: string;
  questionRef: string;
  label: string;
  hint?: string;
  accept?: string;
  multiple?: boolean;
  documents: PartnerDocument[];
  onDocumentsChange: (docs: PartnerDocument[]) => void;
  allowDontHave?: boolean;
  dontHave?: boolean;
  onDontHaveChange?: (val: boolean) => void;
}

export function FileUploadSlot({
  slug,
  questionRef,
  label,
  hint,
  accept = ".pdf,.jpg,.jpeg,.png,.webp,.heic,.heif,.docx,.xlsx,.csv",
  multiple = true,
  documents,
  onDocumentsChange,
  allowDontHave = false,
  dontHave = false,
  onDontHaveChange,
}: FileUploadSlotProps) {
  const [progress, setProgress] = useState<{ name: string; index: number; total: number; fraction: number } | null>(null);
  const isUploading = progress !== null;
  const forVideo = accept.includes("video");
  const [uploadError, setUploadError] = useState<string | null>(null);

  // Filter docs matching this questionRef
  const matchedDocs = documents.filter((d) => d.question_ref === questionRef);

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (files.length === 0) return;

    setUploadError(null);
    const added: PartnerDocument[] = [];
    const errors: string[] = [];
    for (const [i, file] of files.entries()) {
      setProgress({ name: file.name, index: i + 1, total: files.length, fraction: 0 });
      try {
        added.push(
          await uploadFile(slug, questionRef, file, (fraction) =>
            setProgress({ name: file.name, index: i + 1, total: files.length, fraction }),
          ),
        );
      } catch (err) {
        errors.push(err instanceof Error ? err.message : `"${file.name}" couldn't be uploaded.`);
      }
    }
    setProgress(null);
    if (added.length > 0) onDocumentsChange([...documents, ...added]);
    if (errors.length > 0) setUploadError(errors.join(" "));
  };

  const handleDelete = async (docId: string) => {
    try {
      await fetch(`/api/invitation/${slug}/upload?documentId=${docId}`, {
        method: "DELETE",
      });
      onDocumentsChange(documents.filter((d) => d.id !== docId));
    } catch (err) {
      console.error("Failed to delete document", err);
    }
  };

  return (
    <div className="space-y-3 pt-2">
      <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1">
        <label className="text-[15px] font-semibold text-[#1E1A16]">{label}</label>
        <span className="text-xs text-[#9A8E84]">
          {forVideo ? `Up to ${limitLabel(MAX_VIDEO_BYTES)} · MP4, MOV, WebM` : `Up to ${limitLabel(MAX_FILE_BYTES)} per file · PDF, photo, Word, Excel`}
        </span>
      </div>

      {hint && <p className="text-xs text-[#6B6259]">{hint}</p>}

      {/* Upload Box */}
      <div className="relative border-2 border-dashed border-[#E7DFD3] hover:border-[#9A4A2E] rounded-xl p-5 bg-[#FAF7F2]/50 hover:bg-[#FDF0EB]/30 transition-all text-center">
        <input
          type="file"
          id={`upload-${questionRef}`}
          multiple={multiple}
          accept={accept}
          onChange={handleFileSelect}
          disabled={isUploading || dontHave}
          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer disabled:cursor-not-allowed"
        />

        {progress ? (
          <div className="pointer-events-none space-y-2 text-left" aria-live="polite">
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="truncate font-medium text-[#1E1A16]">
                Uploading {progress.name}
                {progress.total > 1 && ` (${String(progress.index)} of ${String(progress.total)})`}
              </span>
              <span className="shrink-0 tabular-nums text-[#6B6259]">{Math.round(progress.fraction * 100)}%</span>
            </div>
            <div
              role="progressbar"
              aria-label={`Uploading ${progress.name}`}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(progress.fraction * 100)}
              className="h-2 w-full overflow-hidden rounded-full bg-[#E7DFD3]"
            >
              <div
                className="h-full rounded-full bg-[#9A4A2E] transition-[width] duration-200"
                style={{ width: `${String(Math.max(2, Math.round(progress.fraction * 100)))}%` }}
              />
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center gap-2 pointer-events-none">
            <div className="w-10 h-10 rounded-full bg-[#FFFFFF] border border-[#E7DFD3] flex items-center justify-center text-[#9A4A2E] shadow-sm">
              <UploadCloud className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm font-medium text-[#1E1A16]">
                {forVideo ? "Click or drag a video here to upload" : "Click or drag files here to upload"}
              </p>
              {!forVideo && <p className="text-xs text-[#6B6259] mt-0.5">You can choose several files at once</p>}
            </div>
          </div>
        )}
      </div>

      {uploadError && (
        <div className="flex items-center gap-2 text-xs text-[#C0392B] bg-[#FEE2E2] p-2 rounded-lg">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          <span>{uploadError}</span>
        </div>
      )}

      {/* Uploaded Documents List */}
      {matchedDocs.length > 0 && (
        <div className="space-y-2 pt-1">
          {matchedDocs.map((doc) => (
            <div
              key={doc.id}
              className="flex items-center justify-between p-2.5 bg-[#FFFFFF] border border-[#E7DFD3] rounded-lg text-xs"
            >
              <div className="flex items-center gap-2 overflow-hidden">
                <FileText className="w-4 h-4 text-[#9A4A2E] flex-shrink-0" />
                <span className="font-medium text-[#1E1A16] truncate max-w-[240px] sm:max-w-md">
                  {doc.file_name}
                </span>
                <span className="text-[#9A8E84] flex-shrink-0">
                  {doc.file_size ? `(${(doc.file_size / (1024 * 1024)).toFixed(2)} MB)` : ""}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#2D7D46] bg-[#EAF7ED] px-2 py-0.5 rounded-full">
                  <CheckCircle2 className="w-3 h-3" /> Uploaded
                </span>
                <button
                  type="button"
                  onClick={() => handleDelete(doc.id)}
                  className="p-1 text-[#9A8E84] hover:text-[#C0392B] rounded transition-colors"
                  title="Remove file"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {allowDontHave && (
        <div className="flex flex-wrap items-center gap-3 pt-1 text-xs">
          <label className="flex items-center gap-1.5 text-[#6B6259] cursor-pointer">
            <input
              type="checkbox"
              checked={dontHave}
              onChange={(e) => onDontHaveChange?.(e.target.checked)}
              className="rounded border-[#E7DFD3] text-[#9A4A2E] focus:ring-[#9A4A2E]"
            />
            <span>I do not have this document (creates review item for Varna team)</span>
          </label>
        </div>
      )}
    </div>
  );
}
