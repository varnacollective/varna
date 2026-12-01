"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { CheckCircle2, FileSpreadsheet, Loader2, XCircle } from "lucide-react";

interface ListState {
  status: "reading" | "review" | "done" | "failed" | "cancelled";
  suppliers: number;
  files: string[];
  hotel: string;
  link: string;
}

const POLL_MS = 4000;

/**
 * A list being read in the background. Checks on it every few seconds; when
 * it finishes (seen reading first, so old chats don't repeat it), tells the
 * assistant, which then sums it up.
 */
export default function ReadingCard({ listId, onFinished }: { listId: string; onFinished: (listId: string) => void }) {
  const [list, setList] = useState<ListState | null>(null);
  const sawReading = useRef(false);
  const told = useRef(false);

  useEffect(() => {
    let stopped = false;
    // A function, so the check is made again after each await.
    const isStopped = () => stopped;
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function check() {
      const response = await fetch(`/api/superadmin/chat/lists/${listId}`).catch(() => null);
      if (isStopped()) return;
      if (response?.ok) {
        const state = (await response.json()) as ListState;
        if (isStopped()) return;
        setList(state);
        if (state.status === "reading") sawReading.current = true;
        else if (sawReading.current && !told.current) {
          told.current = true;
          onFinished(listId);
        }
        if (state.status !== "reading") return;
      }
      timer = setTimeout(() => void check(), POLL_MS);
    }
    void check();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [listId, onFinished]);

  const reading = !list || list.status === "reading";
  const failed = list?.status === "failed" || list?.status === "cancelled";
  return (
    <div className="flex items-start gap-2.5 rounded-[var(--sa-radius-md)] border border-[var(--sa-border)] bg-[var(--sa-canvas)] p-3 text-[13px]" aria-live="polite">
      {reading ? (
        <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-[var(--sa-accent)]" aria-hidden />
      ) : failed ? (
        <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--sa-danger)]" aria-hidden />
      ) : (
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--sa-success)]" aria-hidden />
      )}
      <div className="min-w-0">
        <p className="flex items-center gap-1.5 font-medium text-[var(--sa-ink)]">
          <FileSpreadsheet className="h-3.5 w-3.5 shrink-0" aria-hidden />
          <span className="truncate">{list ? list.files.join(", ") : "Supplier list"}</span>
        </p>
        <p className="text-[12px] text-[var(--sa-muted)]">
          {reading
            ? "Reading… this takes a minute or two. You can keep working."
            : failed
              ? "Could not be read."
              : `${String(list.suppliers)} suppliers found · ${list.hotel}`}
        </p>
        {list && !reading && (
          <Link href={list.link} className="text-[12px] font-medium text-[var(--sa-accent)] underline underline-offset-2">
            Open the review
          </Link>
        )}
      </div>
    </div>
  );
}
