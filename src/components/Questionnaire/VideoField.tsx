"use client";

import type { Question } from "@/lib/assessment/questions";
import type { FieldContext } from "./QuestionField";
import { UploadSlot } from "./UploadSlot";

const MODES = [
  { value: "upload", label: "Upload it" },
  { value: "link", label: "Share a link" },
  { value: "whatsapp", label: "Send on WhatsApp" },
] as const;

/** The production video: uploaded, shared as a link, or sent on WhatsApp. */
export function VideoField({ question, ...ctx }: FieldContext & { question: Extract<Question, { kind: "video" }> }) {
  const mode = ctx.answers[question.key];
  const link = ctx.answers.q6_9_video_link;
  return (
    <div className="space-y-3">
      <div role="radiogroup" aria-label="How to share the video" className="flex flex-wrap gap-2">
        {MODES.map((m) => (
          <label key={m.value} className={`inv-chip has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-[#9A4A2E] !px-3 !py-1.5 !text-[14px] ${mode === m.value ? "active" : ""}`}>
            <input type="radio" name={question.key} value={m.value} checked={mode === m.value} onChange={() => ctx.onChange({ [question.key]: m.value })} className="sr-only" />
            {m.label}
          </label>
        ))}
      </div>
      {mode === "upload" && (
        <UploadSlot slug={ctx.slug} refs={[question.docRef]} label="Production video" accept="video/*" documents={ctx.documents} onDocumentsChange={ctx.onDocumentsChange} />
      )}
      {mode === "link" && (
        <div className="space-y-1">
          <label htmlFor="video-link" className="text-[14px] font-medium text-[#1E1A16]">
            Google Drive, Dropbox or YouTube link
          </label>
          <input
            id="video-link"
            type="url"
            className="inv-input"
            placeholder="https://"
            value={typeof link === "string" ? link : ""}
            onChange={(e) => ctx.onChange({ q6_9_video_link: e.target.value })}
          />
          <p className="inv-hint">Set sharing to &quot;Anyone with the link can view&quot;.</p>
        </div>
      )}
      {mode === "whatsapp" && <p className="inv-hint">Send the video to your Varna contact on WhatsApp. We&apos;ve noted that it&apos;s coming that way.</p>}
    </div>
  );
}
