"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Check, CheckCircle2, Copy, ExternalLink, XCircle } from "lucide-react";
import { PRODUCT_FIELDS, productsOf } from "@/lib/assessment/products";
import type { IdCheck } from "@/lib/scoring/ids";
import { OUTCOME_LABELS, type RegistryLookup, type RegistryOutcome, type RegistryResult } from "@/lib/scoring/registry";
import { call, when } from "./request";

const danger = "text-[var(--sa-danger-fg,#b42318)]";

// ---- flags --------------------------------------------------------------------------

export function FlagList({ flags }: { flags: readonly string[] }) {
  if (flags.length === 0) return null;
  return (
    <ul className="flex flex-col gap-2" aria-label="Things to look at">
      {flags.map((f) => {
        const stop = f.startsWith("Hard stop");
        return (
          <li key={f} className={`flex gap-2 rounded-lg border p-3 text-[13px] ${stop ? "border-[var(--sa-danger-fg,#b42318)] bg-[var(--sa-danger-tint)]" : "border-[var(--sa-warning-fg)] bg-[var(--sa-warning-tint)]"}`}>
            <AlertTriangle className={`mt-0.5 h-4 w-4 shrink-0 ${stop ? danger : "text-[var(--sa-warning-fg)]"}`} aria-hidden />
            <span>{f.replace(/^Hard stop: /, "")}{stop && <strong className={`ml-1 ${danger}`}>(hard stop)</strong>}</span>
          </li>
        );
      })}
    </ul>
  );
}

// ---- answers ------------------------------------------------------------------------

function textOf(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return "";
}

/** One answer as the supplier gave it: text, a list, product rows or supplier rows. */
export function AnswerValue({ kind, value }: { kind: string; value: unknown }) {
  const none = <span className="text-[var(--sa-muted)]">Not answered</span>;
  if (kind === "products") {
    const products = productsOf(value);
    if (products.length === 0) return none;
    return (
      <div className="flex flex-col gap-2">
        {products.map((p, i) => (
          <div key={`${p.name}-${String(i)}`} className="rounded-lg border border-[var(--sa-border)] p-3">
            <p className="font-medium">
              {p.name || `Product ${String(i + 1)}`} {p.hero === "Yes" && <span className="sa-pill sa-pill-active ml-1">Main product</span>}
            </p>
            <dl className="mt-1 grid gap-x-4 gap-y-1 text-[13px] sm:grid-cols-2">
              {PRODUCT_FIELDS.filter((f) => f.key !== "name" && f.key !== "hero" && p[f.key].trim() !== "").map((f) => (
                <div key={f.key} className="min-w-0">
                  <dt className="inline text-[var(--sa-muted)]">{f.label}: </dt>
                  <dd className="inline break-words">{p[f.key]}</dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
      </div>
    );
  }
  if (kind === "suppliers") {
    const rows = Array.isArray(value) ? value.filter((r): r is Record<string, unknown> => typeof r === "object" && r !== null) : [];
    if (rows.length === 0) return none;
    return (
      <ol className="list-decimal pl-5 text-[14px]">
        {rows.map((r, i) => (
          <li key={String(i)}>
            {r.isSelfSourced === true ? "Sources it themselves" : [textOf(r.name) || "No name", textOf(r.location) || "no place"].join(", ")}
            {textOf(r.supplies) && <span className="text-[var(--sa-muted)]"> · {textOf(r.supplies)}</span>}
          </li>
        ))}
      </ol>
    );
  }
  if (Array.isArray(value)) {
    const items = value.map(textOf).filter((v) => v !== "");
    if (items.length === 0) return none;
    return <ul className="list-disc pl-5 text-[14px]">{items.map((v) => <li key={v}>{v}</li>)}</ul>;
  }
  const text = textOf(value);
  return text ? <p className="whitespace-pre-wrap break-words text-[14px]">{text}</p> : none;
}

// ---- registration numbers ----------------------------------------------------------------

const OUTCOME_PILL: Readonly<Record<RegistryOutcome, string>> = { matches: "sa-pill-active", doesnt_match: "sa-pill-declined", not_found: "sa-pill-declined", cancelled: "sa-pill-declined", couldnt_check: "sa-pill-pending" };

/** A number to check on the government's site, with the result buttons. */
/** A number or certificate to look up on its public list; `record` adds the result buttons (government numbers only). */
export function RegistryCheck({ lookup, latest, runId, editable, record: recordable = true }: { lookup: RegistryLookup; latest: RegistryResult | undefined; runId: string; editable: boolean; record?: boolean }) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const noteId = useId();

  async function record(outcome: RegistryOutcome) {
    setBusy(true);
    const result = await call("POST", `/api/superadmin/scoring/runs/${runId}/registry`, { kind: lookup.kind, number: lookup.number, outcome, note: note.trim() || null });
    setBusy(false);
    setError(result.ok ? null : result.error);
    if (result.ok) {
      setNote("");
      setWrong(false);
      router.refresh();
    }
  }

  const small = "rounded-md border border-[var(--sa-border)] bg-white px-2 py-1 text-[12px] hover:border-[var(--sa-accent)] disabled:opacity-50";
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-[var(--sa-border)] bg-[var(--sa-sand)] p-2.5 text-[13px]">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">{lookup.portal.register.charAt(0).toUpperCase() + lookup.portal.register.slice(1)}</span>
        {recordable && (latest ? <span className={`sa-pill ${OUTCOME_PILL[latest.outcome]}`}>{OUTCOME_LABELS[latest.outcome]}</span> : <span className="sa-pill sa-pill-pending">Not checked yet</span>)}
        {lookup.portal.url && (
          <a className="ml-auto inline-flex items-center gap-1 text-[12px] underline" href={lookup.portal.url} target="_blank" rel="noopener noreferrer">
            Open the {lookup.portal.register} <ExternalLink className="h-3.5 w-3.5" aria-hidden /> <span className="sr-only">(opens in a new tab)</span>
          </a>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px]">
        <span className="text-[var(--sa-muted)]">Paste one of these into their search:</span>
        {!lookup.number.startsWith("file ") && <CopyText text={lookup.number} />}
        {lookup.expectNames.map((n) => <CopyText key={n} text={n} />)}
      </div>
      <p className="text-[12px]">
        Should show <strong>{lookup.expectNames.join(" or ") || "the business's name"}</strong>.{" "}
        <span className="text-[var(--sa-muted)]">{lookup.portal.steps}</span>
      </p>
      {recordable && latest && (
        <p className="text-[12px] text-[var(--sa-muted)]">
          {latest.method === "automatic" ? `Checked by ${latest.checkedBy}` : "Checked by hand"}, {when(latest.checkedAt)}{latest.note && `: ${latest.note}`}
        </p>
      )}
      {recordable && editable && (
        wrong ? (
          <div className="flex flex-col gap-1.5">
            <label htmlFor={noteId} className="text-[12px] font-medium">What was wrong? (optional)</label>
            <input id={noteId} className="sa-input h-8 w-full text-[12px]" placeholder="e.g. not listed, another company's name, expired" value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} />
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className={`${small} font-medium ${danger}`} disabled={busy} onClick={() => void record("doesnt_match")}>
                Save: it&apos;s not right
              </button>
              <button type="button" className="text-[12px] underline" onClick={() => setWrong(false)}>Back</button>
            </div>
          </div>
        ) : (
          <div role="group" aria-label={`Result for ${lookup.number}`} className="flex flex-wrap items-center gap-2">
            <button type="button" className={`${small} border-[var(--sa-accent)] font-medium text-[var(--sa-accent)]`} disabled={busy} onClick={() => void record("matches")}>
              ✓ Found, and it matches
            </button>
            <button type="button" className={small} disabled={busy} onClick={() => setWrong(true)}>
              ✗ Not found, or something&apos;s wrong
            </button>
            <button type="button" className="text-[12px] text-[var(--sa-muted)] underline" disabled={busy} onClick={() => void record("couldnt_check")}>
              Couldn&apos;t check
            </button>
          </div>
        )
      )}
      {error && <p role="alert" className={`text-[12px] ${danger}`}>{error}</p>}
    </div>
  );
}

/** A value to paste into another site's search, with a Copy button. */
function CopyText({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  }
  return (
    <span className="inline-flex items-center gap-1">
      <code className="rounded bg-white px-1.5 py-0.5 text-[12px]">{text}</code>
      <button type="button" className="inline-flex items-center gap-0.5 text-[12px] text-[var(--sa-accent)] underline" onClick={() => void copy()} aria-label={`Copy ${text}`}>
        {copied ? <Check className="h-3.5 w-3.5" aria-hidden /> : <Copy className="h-3.5 w-3.5" aria-hidden />}
        {copied ? "Copied" : "Copy"}
      </button>
      <span className="sr-only" aria-live="polite">{copied ? "Copied" : ""}</span>
    </span>
  );
}

/** The free checks on a number: format, PAN, state, year. */
export function IdChecks({ checks }: { checks: readonly IdCheck[] }) {
  if (checks.length === 0) return null;
  return (
    <ul className="flex flex-col gap-1 text-[13px]">
      {checks.map((c, i) => (
        <li key={`${c.label}-${String(i)}`} className="flex gap-1.5">
          {c.result === "passed" ? (
            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--sa-success-fg)]" aria-label="Passed" />
          ) : c.result === "failed" ? (
            <XCircle className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${danger}`} aria-label="Failed" />
          ) : (
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--sa-warning-fg)]" aria-label="Look at this" />
          )}
          <span>{c.detail}</span>
        </li>
      ))}
    </ul>
  );
}

