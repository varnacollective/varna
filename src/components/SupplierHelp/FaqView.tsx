"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { FaqRow, Suggestion } from "@/lib/supplier-help/admin";
import { request } from "./request";

interface Props {
  entries: FaqRow[];
  suggestions: Suggestion[];
}

interface Draft {
  id: string | null;
  question: string;
  answer: string;
}

const EMPTY: Draft = { id: null, question: "", answer: "" };

function EntryForm({ draft, onDone }: { draft: Draft; onDone: () => void }) {
  const router = useRouter();
  const [value, setValue] = useState(draft);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const prefix = draft.id ?? "new";

  async function save() {
    setBusy(true);
    const body = { question: value.question, answer: value.answer };
    const problem = value.id
      ? await request("PUT", `/api/superadmin/supplier-help/faq/${value.id}`, body)
      : await request("POST", "/api/superadmin/supplier-help/faq", body);
    setBusy(false);
    setError(problem);
    if (!problem) {
      onDone();
      router.refresh();
    }
  }

  return (
    <div className="sa-card flex flex-col gap-3 p-4">
      <label className="sa-label" htmlFor={`${prefix}-q`}>
        Topic or question
      </label>
      <input
        id={`${prefix}-q`}
        className="sa-input"
        maxLength={500}
        value={value.question}
        onChange={(e) => setValue({ ...value, question: e.target.value })}
      />
      <label className="sa-label" htmlFor={`${prefix}-a`}>
        Fact (the AI may only repeat what this says)
      </label>
      <textarea
        id={`${prefix}-a`}
        className="sa-input min-h-[100px]"
        maxLength={4000}
        value={value.answer}
        onChange={(e) => setValue({ ...value, answer: e.target.value })}
      />
      {error && (
        <p role="alert" className="text-[13px] text-[var(--sa-danger,#b42318)]">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button
          type="button"
          className="sa-btn-primary"
          disabled={busy || !value.question.trim() || !value.answer.trim()}
          onClick={() => void save()}
        >
          {busy ? "Saving…" : "Save"}
        </button>
        <button type="button" className="sa-btn-secondary" onClick={onDone}>
          Cancel
        </button>
      </div>
    </div>
  );
}

export default function FaqView({ entries, suggestions }: Props) {
  const router = useRouter();
  const [editing, setEditing] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function remove(id: string) {
    if (!window.confirm("Delete this fact?")) return;
    setError(await request("DELETE", `/api/superadmin/supplier-help/faq/${id}`));
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-6">
      {suggestions.length > 0 && (
        <section className="flex flex-col gap-2" aria-labelledby="suggestions-title">
          <h2 id="suggestions-title" className="sa-section-title">
            Asked more than once (add a fact?)
          </h2>
          <ul className="flex flex-col gap-2">
            {suggestions.map((s) => (
              <li key={s.question} className="sa-card flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between">
                <span className="break-words text-[13px]">
                  &ldquo;{s.question}&rdquo; <span className="text-[var(--sa-muted)]">· asked {s.count} times</span>
                </span>
                <button
                  type="button"
                  className="sa-btn-secondary w-fit shrink-0"
                  onClick={() => setEditing({ ...EMPTY, question: s.question })}
                >
                  Add a fact
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="flex flex-col gap-3" aria-labelledby="faq-title">
        <div className="flex items-center justify-between gap-2">
          <h2 id="faq-title" className="sa-section-title">
            Facts ({entries.length})
          </h2>
          {!editing && (
            <button type="button" className="sa-btn-primary" onClick={() => setEditing(EMPTY)}>
              Add a fact
            </button>
          )}
        </div>
        {editing && <EntryForm key={editing.id ?? "new"} draft={editing} onDone={() => setEditing(null)} />}
        {error && (
          <p role="alert" className="text-[13px] text-[var(--sa-danger,#b42318)]">
            {error}
          </p>
        )}
        {entries.length === 0 && !editing && (
          <p className="sa-card p-6 text-[13px] text-[var(--sa-muted)]">
            No facts yet, so the AI can&apos;t answer questions about Varna. Add facts and it starts answering.
          </p>
        )}
        <ul className="flex flex-col gap-3">
          {entries.map((e) => (
            <li key={e.id} className="sa-card p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <p className="break-words text-[14px] font-medium">{e.question}</p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    className="sa-btn-secondary"
                    onClick={() => setEditing({ id: e.id, question: e.question, answer: e.answer })}
                  >
                    Edit
                  </button>
                  <button type="button" className="sa-btn-secondary" onClick={() => void remove(e.id)}>
                    Delete
                  </button>
                </div>
              </div>
              <p className="mt-1 whitespace-pre-wrap break-words text-[13px] text-[var(--sa-muted)]">{e.answer}</p>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
