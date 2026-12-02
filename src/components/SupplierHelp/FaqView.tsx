"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { FaqRow, Suggestion } from "@/lib/supplier-help/admin";
import { request } from "./request";

interface Hotel {
  id: string;
  name: string;
}

interface Props {
  entries: FaqRow[];
  suggestions: Suggestion[];
  hotels: Hotel[];
}

interface Draft {
  id: string | null;
  hotelId: string | null;
  question: string;
  answer: string;
}

const EMPTY: Draft = { id: null, hotelId: null, question: "", answer: "" };

function EntryForm({ draft, hotels, onDone }: { draft: Draft; hotels: Hotel[]; onDone: () => void }) {
  const router = useRouter();
  const [value, setValue] = useState(draft);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const prefix = draft.id ?? "new";

  async function save() {
    setBusy(true);
    const body = { hotelId: value.hotelId, question: value.question, answer: value.answer };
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
      <label className="sa-label" htmlFor={`${prefix}-hotel`}>
        For
      </label>
      <select
        id={`${prefix}-hotel`}
        className="sa-input"
        value={value.hotelId ?? ""}
        onChange={(e) => setValue({ ...value, hotelId: e.target.value || null })}
      >
        <option value="">All hotels</option>
        {hotels.map((h) => (
          <option key={h.id} value={h.id}>
            {h.name}
          </option>
        ))}
      </select>
      <label className="sa-label" htmlFor={`${prefix}-q`}>
        Question
      </label>
      <input
        id={`${prefix}-q`}
        className="sa-input"
        maxLength={500}
        value={value.question}
        onChange={(e) => setValue({ ...value, question: e.target.value })}
      />
      <label className="sa-label" htmlFor={`${prefix}-a`}>
        Answer (the AI may only repeat what this says)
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

export default function FaqView({ entries, suggestions, hotels }: Props) {
  const router = useRouter();
  const [editing, setEditing] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const hotelName = (id: string | null) => (id ? (hotels.find((h) => h.id === id)?.name ?? id) : "All hotels");

  async function remove(id: string) {
    if (!window.confirm("Delete this FAQ entry?")) return;
    setError(await request("DELETE", `/api/superadmin/supplier-help/faq/${id}`));
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-6">
      {suggestions.length > 0 && (
        <section className="flex flex-col gap-2" aria-labelledby="suggestions-title">
          <h2 id="suggestions-title" className="sa-section-title">
            Asked more than once (add to the FAQ?)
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
                  Add to FAQ
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="flex flex-col gap-3" aria-labelledby="faq-title">
        <div className="flex items-center justify-between gap-2">
          <h2 id="faq-title" className="sa-section-title">
            FAQ ({entries.length})
          </h2>
          {!editing && (
            <button type="button" className="sa-btn-primary" onClick={() => setEditing(EMPTY)}>
              Add entry
            </button>
          )}
        </div>
        {editing && <EntryForm key={editing.id ?? "new"} draft={editing} hotels={hotels} onDone={() => setEditing(null)} />}
        {error && (
          <p role="alert" className="text-[13px] text-[var(--sa-danger,#b42318)]">
            {error}
          </p>
        )}
        {entries.length === 0 && !editing && (
          <p className="sa-card p-6 text-[13px] text-[var(--sa-muted)]">
            The FAQ is empty, so every supplier question goes to the team. Add entries and the AI starts answering.
          </p>
        )}
        <ul className="flex flex-col gap-3">
          {entries.map((e) => (
            <li key={e.id} className="sa-card p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="sa-pill sa-pill-draft">{hotelName(e.hotelId)}</span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    className="sa-btn-secondary"
                    onClick={() => setEditing({ id: e.id, hotelId: e.hotelId, question: e.question, answer: e.answer })}
                  >
                    Edit
                  </button>
                  <button type="button" className="sa-btn-secondary" onClick={() => void remove(e.id)}>
                    Delete
                  </button>
                </div>
              </div>
              <p className="mt-2 break-words text-[14px] font-medium">{e.question}</p>
              <p className="mt-1 whitespace-pre-wrap break-words text-[13px] text-[var(--sa-muted)]">{e.answer}</p>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
