"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Copy } from "lucide-react";

interface Props {
  slug: string;
  /** The hotel that asked for this assessment, if any. */
  hotelName: string | null;
  /** When their latest assessment was submitted, already formatted ("12 November 2026"). */
  submittedOn: string;
}

type Choice = "copy" | "fresh";

/**
 * Shown once, before the form, to a supplier already on Varna: copy their
 * latest submitted assessment into this one, or start fresh. Never names the
 * hotel the earlier assessment was for.
 */
export default function CopyChoice({ slug, hotelName, submittedOn }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState<Choice | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [failedFiles, setFailedFiles] = useState(0);

  async function choose(choice: Choice) {
    setBusy(choice);
    setError(null);
    try {
      const res = await fetch(`/api/invitation/${encodeURIComponent(slug)}/copy`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ choice }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: unknown; failedFiles?: unknown };
      if (!res.ok) {
        setError(typeof data.error === "string" ? data.error : "Something went wrong. Please try again.");
        setBusy(null);
        return;
      }
      if (typeof data.failedFiles === "number" && data.failedFiles > 0) {
        setFailedFiles(data.failedFiles);
        setBusy(null);
        return;
      }
      router.refresh();
    } catch {
      setError("No connection. Please check your internet and try again.");
      setBusy(null);
    }
  }

  const forHotel = hotelName ? <strong className="text-[#1E1A16]">{hotelName}</strong> : "this hotel";

  return (
    <div className="flex flex-1 items-center justify-center">
      <div className="w-full max-w-[480px] space-y-6 rounded-2xl border border-[#E7DFD3] bg-white p-6 shadow-sm sm:p-8">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#FAF7F2] text-[#9A4A2E]">
            <Copy className="h-5 w-5" aria-hidden="true" />
          </span>
          <h1 className="text-[24px] font-semibold normal-case leading-tight tracking-normal text-[#1E1A16]">
            You&apos;ve done this before
          </h1>
        </div>

        {failedFiles > 0 ? (
          <>
            <p role="status" className="text-[16px] leading-relaxed text-[#4A433D]">
              Your answers are copied, but {failedFiles === 1 ? "1 document" : `${String(failedFiles)} documents`} couldn&apos;t be.
              Please upload {failedFiles === 1 ? "it" : "them"} again in the form.
            </p>
            <button
              type="button"
              onClick={() => router.refresh()}
              className="inv-btn-primary w-full !py-3.5 !text-[16px] font-medium"
            >
              Continue
            </button>
          </>
        ) : (
          <>
            <div className="space-y-3 text-[16px] leading-relaxed text-[#4A433D]">
              <p>
                You completed a Varna assessment on <strong className="text-[#1E1A16]">{submittedOn}</strong>. Copy its
                answers and documents into this one for {forHotel}?
              </p>
              <ul className="list-disc space-y-1 pl-5">
                <li>You can change anything before you submit.</li>
                <li>Your earlier assessment stays as it is.</li>
                <li>If you&apos;ve done more than one, we copy the most recent.</li>
              </ul>
            </div>

            {error && (
              <p role="alert" className="rounded-lg bg-[#FDECEA] px-3 py-2 text-[16px] text-[#B42318]">
                {error}
              </p>
            )}

            <div className="space-y-3">
              <button
                type="button"
                onClick={() => void choose("copy")}
                disabled={busy !== null}
                className="inv-btn-primary w-full !py-3.5 !text-[16px] font-medium disabled:opacity-60"
              >
                {busy === "copy" ? "Copying…" : "Copy my answers"}
              </button>
              <button
                type="button"
                onClick={() => void choose("fresh")}
                disabled={busy !== null}
                className="inv-btn-secondary w-full !py-3.5 !text-[16px] font-medium disabled:opacity-60"
              >
                {busy === "fresh" ? "Starting…" : "Start fresh"}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
