"use client";

import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { DOCUMENT_GROUPS, inSlot, type DocumentSlot, type NotHeld } from "@/lib/assessment/documents";
import type { PartnerDocument } from "@/components/invitation/types";
import type { Answers } from "@/lib/assessment/questions";
import { UploadSlot } from "./UploadSlot";

interface Props {
  slug: string;
  answers: Answers;
  /** Saves answers (the "not registered" choices answer a section 1 question). */
  onChange: (updates: Record<string, unknown>) => void;
  documents: PartnerDocument[];
  onDocumentsChange: (docs: PartnerDocument[]) => void;
  /** A file was removed; returns a note to show under its slot, if any. */
  onRemoved?: (doc: PartnerDocument) => string | null;
  /** What removing a file also clears, for its confirmation. */
  removalWarning?: (doc: PartnerDocument) => string | null;
  /** Whether documents are read to fill in answers. */
  reading: boolean;
  /** The "fill my answers" panel, under the slots. */
  children?: ReactNode;
}

/** Step 1: every document on one page, before the questions. */
export function DocumentsStep({ reading, slug, answers, onChange, documents, onDocumentsChange, onRemoved, removalWarning, children }: Props) {
  return (
    <div className="space-y-6">
      <div className="space-y-2 border-b border-[#E7DFD3] pb-4">
        <h2 className="font-serif text-2xl font-normal text-[#1E1A16]">Start with your documents</h2>
        <p className="text-[15px] leading-relaxed text-[#4A433D]">
          {reading ? (
            <>
              Upload what you have. We read them and fill in as many answers as we can, so there&apos;s less to type. You check
              every answer before you submit, and we never change an answer you&apos;ve typed yourself.
            </>
          ) : (
            "Upload what you have. Your documents back up your answers and help us review your assessment. Then continue to the questions."
          )}
        </p>
        <p className="text-[14px] text-[#6B6259]">Don&apos;t have something? Skip it. You can add files later too.</p>
      </div>

      {DOCUMENT_GROUPS.map((group) => {
        const slots = (
          <ul className="space-y-2">
            {group.slots.map((slot) => (
              <li key={slot.ref} className="inv-card space-y-2 p-4">
                <div>
                  <p className="text-[15px] font-semibold text-[#1E1A16]">
                    {slot.title}
                  </p>
                  {(slot.hint || (reading && slot.readHint)) && (
                    <p className="text-[13px] text-[#6B6259]">{[slot.hint, reading ? slot.readHint : ""].filter(Boolean).join(" ")}</p>
                  )}
                </div>
                <UploadSlot
                  slug={slug}
                  refs={[slot.ref, ...(slot.alsoRefs ?? [])]}
                  label={slot.title}
                  documents={documents}
                  onDocumentsChange={onDocumentsChange}
                  {...(onRemoved ? { onRemoved } : {})}
                  {...(removalWarning ? { removalWarning } : {})}
                />
                {slot.notHeld && !documents.some((d) => inSlot(slot, d.question_ref)) && (
                  <NotHeldChoice slot={slot} notHeld={slot.notHeld} answers={answers} onChange={onChange} />
                )}
              </li>
            ))}
          </ul>
        );
        if (group.folded) {
          const count = documents.filter((d) => group.slots.some((s) => inSlot(s, d.question_ref))).length;
          return (
            <details key={group.title} open={count > 0} className="group space-y-2">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-xl border border-[#E7DFD3] bg-white px-4 py-3 focus-visible:outline-2 focus-visible:outline-[#9A4A2E] [&::-webkit-details-marker]:hidden">
                <span>
                  <span className="block text-[15px] font-semibold text-[#1E1A16]">{group.title}</span>
                  <span className="block text-[13px] text-[#6B6259]">
                    {count > 0 ? `${String(count)} file${count === 1 ? "" : "s"}` : (group.summary ?? "If you have them.")}
                  </span>
                </span>
                <ChevronDown className="h-5 w-5 shrink-0 text-[#6B6259] transition-transform group-open:rotate-180" aria-hidden="true" />
              </summary>
              <div className="pt-2">{slots}</div>
            </details>
          );
        }
        return (
          <section key={group.title} aria-labelledby={`docs-${group.title}`} className="space-y-2">
            <h3 id={`docs-${group.title}`} className="text-[13px] font-semibold uppercase tracking-wide text-[#6B6259]">
              {group.title}
            </h3>
            {slots}
          </section>
        );
      })}

      {children}
    </div>
  );
}

/** Under an empty registration slot: say it isn't held, which answers the question in section 1 too. */
function NotHeldChoice({ slot, notHeld, answers, onChange }: { slot: DocumentSlot; notHeld: NotHeld; answers: Answers; onChange: Props["onChange"] }) {
  const chosen = notHeld.options.find((o) => o.value === answers[notHeld.key]);
  if (chosen) {
    return (
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-[#1E5631]">
        <span>
          Noted: {chosen.label.toLowerCase()}. No certificate needed.
        </span>
        <button
          type="button"
          onClick={() => onChange({ [notHeld.key]: "" })}
          className="rounded text-[#6B6259] underline underline-offset-2 hover:text-[#9A4A2E] focus-visible:outline-2 focus-visible:outline-[#9A4A2E]"
        >
          Undo<span className="sr-only">: {slot.title}</span>
        </button>
      </p>
    );
  }
  return (
    <div role="group" aria-label={notHeld.prompt} className="flex flex-wrap items-center gap-2 text-[13px]">
      <span className="text-[#6B6259]">{notHeld.prompt}</span>
      {notHeld.options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange({ [notHeld.key]: o.value })}
          className="rounded-full border border-[#E7DFD3] bg-white px-3 py-1 text-[#4A433D] hover:border-[#9A4A2E] hover:text-[#9A4A2E] focus-visible:outline-2 focus-visible:outline-[#9A4A2E]"
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
