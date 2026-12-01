"use client";

import { useRef, useState, type KeyboardEvent } from "react";
import { ArrowUp, Paperclip, X } from "lucide-react";
import FilePreview, { type PreviewTarget } from "@/components/ListUpload/FilePreview";
import { ACCEPT_ATTRIBUTE, ACCEPTED_FILE, MAX_FILE_BYTES, MAX_FILES } from "@/lib/list-uploads/files";

interface Props {
  busy: boolean;
  draft: string;
  setDraft: (text: string) => void;
  onSend: (text: string, files: File[]) => void;
  inputRef: React.RefObject<HTMLTextAreaElement | null>;
}

/** Where the user types, and attaches files (button, drop or paste). Enter sends; Shift+Enter adds a line. */
export default function Composer({ busy, draft, setDraft, onSend, inputRef }: Props) {
  const [files, setFiles] = useState<File[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const [preview, setPreview] = useState<PreviewTarget | null>(null);
  const picker = useRef<HTMLInputElement>(null);

  function add(list: FileList | File[]) {
    const incoming = [...list];
    const bad = incoming.find((f) => !ACCEPTED_FILE.test(f.name));
    const big = incoming.find((f) => f.size > MAX_FILE_BYTES);
    setProblem(bad ? `${bad.name} can't be read.` : big ? `${big.name} is over 15 MB.` : null);
    const ok = incoming.filter((f) => ACCEPTED_FILE.test(f.name) && f.size <= MAX_FILE_BYTES);
    setFiles((old) => [...old, ...ok].slice(0, MAX_FILES));
  }

  function send() {
    if (busy || (!draft.trim() && files.length === 0)) return;
    onSend(draft, files);
    setDraft("");
    setFiles([]);
    setProblem(null);
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      send();
    }
  }

  return (
    <div
      className="border-t border-[var(--sa-border)] p-3"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        if (!busy) add(e.dataTransfer.files);
      }}
    >
      {files.length > 0 && (
        <ul className="mb-2 flex flex-wrap gap-1.5" aria-label="Attached files">
          {files.map((f, i) => (
            <li key={`${f.name}-${String(i)}`} className="inline-flex max-w-full items-center gap-1 rounded-full bg-[var(--sa-sand)] py-0.5 pl-2.5 pr-1 text-[12px]">
              <button
                type="button"
                title="Preview"
                aria-label={`Preview ${f.name}`}
                className="cursor-pointer truncate hover:underline"
                onClick={() => setPreview({ name: f.name, load: () => Promise.resolve(f) })}
              >
                {f.name}
              </button>
              <button
                type="button"
                aria-label={`Remove ${f.name}`}
                className="cursor-pointer rounded-full p-0.5 hover:bg-[var(--sa-sand-hover)]"
                onClick={() => setFiles((old) => old.filter((_, j) => j !== i))}
              >
                <X className="h-3 w-3" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      {preview && <FilePreview {...preview} onClose={() => setPreview(null)} />}
      {problem && <p role="alert" className="mb-2 text-[12px] text-[var(--sa-danger-fg)]">{problem}</p>}
      <div className="flex items-end gap-2 rounded-[var(--sa-radius-md)] border border-[var(--sa-border-strong)] bg-[var(--sa-white)] p-1.5 focus-within:border-[var(--sa-accent)]">
        <input
          ref={picker}
          type="file"
          multiple
          accept={ACCEPT_ATTRIBUTE}
          className="hidden"
          onChange={(e) => {
            if (e.target.files) add(e.target.files);
            e.target.value = "";
          }}
        />
        <button
          type="button"
          aria-label="Attach files"
          title="Attach a supplier list (Excel, CSV, PDF, photo…)"
          disabled={busy}
          onClick={() => picker.current?.click()}
          className="cursor-pointer rounded p-1.5 text-[var(--sa-muted)] hover:bg-[var(--sa-sand)] hover:text-[var(--sa-ink)] disabled:cursor-not-allowed! disabled:opacity-50"
        >
          <Paperclip className="h-4 w-4" aria-hidden />
        </button>
        <label htmlFor="assistant-input" className="sr-only">Message the assistant</label>
        <textarea
          id="assistant-input"
          ref={inputRef}
          rows={1}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKeyDown}
          onPaste={(e) => {
            if (e.clipboardData.files.length > 0) {
              e.preventDefault();
              add(e.clipboardData.files);
            }
          }}
          placeholder="Ask, or attach a supplier list…"
          className="max-h-40 min-h-[32px] flex-1 resize-none bg-transparent px-1 py-1.5 text-[13px] text-[var(--sa-ink)] outline-none [field-sizing:content] placeholder:text-[var(--sa-caption)]"
        />
        <button
          type="button"
          aria-label="Send"
          disabled={busy || (!draft.trim() && files.length === 0)}
          onClick={send}
          className="cursor-pointer rounded-[var(--sa-radius-sm)] bg-[var(--sa-accent)] p-1.5 text-white hover:bg-[var(--sa-accent-hover)] disabled:cursor-not-allowed! disabled:opacity-40"
        >
          <ArrowUp className="h-4 w-4" aria-hidden />
        </button>
      </div>
    </div>
  );
}
