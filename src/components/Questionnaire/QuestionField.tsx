"use client";

import type { ReactNode } from "react";
import { Check } from "lucide-react";
import type { Answers, Choice, Question } from "@/lib/assessment/questions";
import type { PartnerDocument } from "@/components/invitation/types";
import { SuppliersField } from "./SuppliersField";
import { ProductsField } from "./ProductsField";
import { UploadSlot } from "./UploadSlot";
import { VideoField } from "./VideoField";

export interface FieldContext {
  slug: string;
  answers: Answers;
  onChange: (updates: Record<string, unknown>) => void;
  documents: PartnerDocument[];
  onDocumentsChange: (docs: PartnerDocument[]) => void;
}

interface Props extends FieldContext {
  question: Question;
  /** Shown under the question's label: where an answer came from, or a suggestion. */
  note?: ReactNode;
}

export function RequiredMark() {
  return (
    <>
      <span className="ml-0.5 font-bold text-[#C0392B]" aria-hidden="true">*</span>
      <span className="sr-only"> (required)</span>
    </>
  );
}

const asText = (v: unknown): string => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");
const asList = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

/** One question: its number, label, hint and answer field. */
export function QuestionField({ question: q, note, ...ctx }: Props) {
  const id = `q-${q.ref}`;
  const hintId = q.hint ? `${id}-hint` : undefined;
  const title = (
    <>
      {q.ref} {q.label}
      {q.required && <RequiredMark />}
    </>
  );
  const hint = q.hint ? (
    <p id={hintId} className="inv-hint">
      {q.hint}
    </p>
  ) : null;

  // Choice questions are a group: a fieldset whose legend is the question.
  if (q.kind === "single" || q.kind === "multi") {
    return (
      <fieldset className="inv-card space-y-3 p-4 sm:p-5" aria-describedby={hintId}>
        <legend className="sr-only">
          {q.ref} {q.label}
        </legend>
        <p aria-hidden="true" className="text-[15px] font-semibold text-[#1E1A16]">
          {title}
        </p>
        {hint}
        {note}
        {q.kind === "single" ? <SingleChoice question={q} {...ctx} /> : <MultiChoice question={q} {...ctx} />}
      </fieldset>
    );
  }

  return (
    <div className="inv-card space-y-2 p-4 sm:p-5">
      {q.kind === "suppliers" || q.kind === "products" || q.kind === "video" || q.kind === "upload" ? (
        <h3 className="text-[15px] font-semibold normal-case tracking-normal text-[#1E1A16]">{title}</h3>
      ) : (
        <label htmlFor={id} className="block text-[15px] font-semibold text-[#1E1A16]">
          {title}
        </label>
      )}
      {hint}
      {note}
      <FieldInput id={id} hintId={hintId} question={q} {...ctx} />
    </div>
  );
}

function FieldInput({ id, hintId, question: q, ...ctx }: FieldContext & { id: string; hintId: string | undefined; question: Question }) {
  const value = asText(ctx.answers[q.key]);
  const set = (v: unknown) => ctx.onChange({ [q.key]: v });
  const common = { id, "aria-describedby": hintId, "aria-required": q.required ?? false };

  switch (q.kind) {
    case "text":
    case "email":
    case "tel":
      return (
        <input
          {...common}
          type={q.kind}
          className="inv-input"
          value={value}
          placeholder={q.placeholder}
          autoComplete={q.kind === "email" ? "email" : q.kind === "tel" ? "tel" : "off"}
          onChange={(e) => set(e.target.value)}
        />
      );
    case "textarea":
      return <textarea {...common} rows={4} className="inv-textarea" value={value} placeholder={q.placeholder} onChange={(e) => set(e.target.value)} />;
    case "number":
      return (
        <input
          {...common}
          type="number"
          inputMode="numeric"
          min={q.min}
          max={q.max ?? (q.key === "q1_3_year_founded" ? new Date().getFullYear() : undefined)}
          className="inv-input max-w-xs"
          value={value}
          placeholder={q.placeholder}
          onChange={(e) => set(e.target.value)}
        />
      );
    case "select":
      return (
        <select {...common} className="inv-select" value={value} onChange={(e) => set(e.target.value)}>
          <option value="">{q.placeholder}</option>
          {/* An earlier answer not in the list is kept, not lost. */}
          {value && !q.options.includes(value) && <option value={value}>{value}</option>}
          {q.options.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      );
    case "suppliers":
      return <SuppliersField value={ctx.answers[q.key]} onChange={set} />;
    case "products":
      return <ProductsField {...ctx} value={ctx.answers[q.key]} onChange={set} />;
    case "video":
      return <VideoField {...ctx} question={q} />;
    case "upload":
      return <UploadSlot slug={ctx.slug} refs={[q.docRef]} label={q.label} documents={ctx.documents} onDocumentsChange={ctx.onDocumentsChange} accept="image/*" />;
    default:
      return null;
  }
}

function ChoiceCard({ type, name, choice, checked, onChange }: { type: "radio" | "checkbox"; name: string; choice: Choice; checked: boolean; onChange: () => void }) {
  return (
    <label className={`inv-choice-card has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[#9A4A2E] ${checked ? "selected" : ""}`}>
      <input type={type} name={name} value={choice.value} checked={checked} onChange={onChange} className="sr-only" />
      <span className={type === "radio" ? "inv-choice-circle" : "inv-choice-square"} aria-hidden="true">
        {checked && (type === "radio" ? <span className="inv-choice-circle-inner" /> : <Check className="h-3 w-3" />)}
      </span>
      <span className="text-[15px] leading-snug text-[#1E1A16]">
        {choice.value}
        {choice.hint && <span className="block text-[13px] text-[#6B6259]">{choice.hint}</span>}
      </span>
    </label>
  );
}

function SingleChoice({ question: q, answers, onChange }: FieldContext & { question: Extract<Question, { kind: "single" }> }) {
  const value = asText(answers[q.key]);
  const short = q.options.every((o) => o.value.length <= 12);
  return (
    <div className={short ? "grid grid-cols-2 gap-2 sm:grid-cols-3" : "space-y-2"}>
      {/* An earlier answer that's no longer an option stays visible until changed. */}
      {value && !q.options.some((o) => o.value === value) && (
        <ChoiceCard type="radio" name={q.key} choice={{ value, hint: "Your earlier answer" }} checked onChange={() => undefined} />
      )}
      {q.options.map((o) => (
        <ChoiceCard key={o.value} type="radio" name={q.key} choice={o} checked={value === o.value} onChange={() => onChange({ [q.key]: o.value })} />
      ))}
    </div>
  );
}

function MultiChoice({ question: q, answers, onChange }: FieldContext & { question: Extract<Question, { kind: "multi" }> }) {
  const selected = asList(answers[q.key]);
  const toggle = (option: string) => {
    let next: string[];
    if (selected.includes(option)) next = selected.filter((s) => s !== option);
    else if (q.none !== undefined && option === q.none) next = [option];
    else next = [...selected.filter((s) => s !== q.none), option];
    onChange({ [q.key]: next });
  };
  const otherId = `q-${q.ref}-other`;
  const otherKey = q.otherKey;
  return (
    <div className={q.options.length > 8 ? "grid gap-2 sm:grid-cols-2" : "space-y-2"}>
      {q.options.map((o) => (
        <ChoiceCard key={o.value} type="checkbox" name={q.key} choice={o} checked={selected.includes(o.value)} onChange={() => toggle(o.value)} />
      ))}
      {otherKey !== undefined && selected.includes("Other") && (
        <div className="space-y-1 pt-1">
          <label htmlFor={otherId} className="text-[14px] font-medium text-[#1E1A16]">
            Other: which?
          </label>
          <input
            id={otherId}
            className="inv-input"
            value={asText(answers[otherKey])}
            onChange={(e) => onChange({ [otherKey]: e.target.value })}
          />
        </div>
      )}
    </div>
  );
}
