"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { HelpSettings } from "@/agents/support/help";
import type { HotelSpend } from "@/lib/supplier-help/admin";
import { formatUsd, request } from "./request";

interface Hotel {
  id: string;
  name: string;
}

interface Props {
  settings: HelpSettings;
  spend: HotelSpend[];
  hotels: Hotel[];
  /** False when GEMINI_API_KEY or the model isn't set. */
  aiConfigured: boolean;
}

type NumberKey = "supplierDailyQuestions" | "supplierTotalQuestions" | "maxQuestionChars" | "supplierTotalUsd" | "hotelMonthlyUsd" | "overallMonthlyUsd";

const NUMBERS: { key: NumberKey; label: string; hint: string; step: number }[] = [
  { key: "supplierDailyQuestions", label: "AI answers per supplier per day", hint: "AI answers per supplier per day. Past this their questions go to the team.", step: 1 },
  { key: "supplierTotalQuestions", label: "AI answers per supplier in total", hint: "AI answers per supplier ever. Past this their questions go to the team.", step: 1 },
  { key: "maxQuestionChars", label: "Longest question (characters)", hint: "Longer questions are refused.", step: 10 },
  { key: "supplierTotalUsd", label: "AI spend per supplier in total (US$)", hint: "Help chat and document reading together. Past this the supplier gets no more AI.", step: 0.05 },
  { key: "hotelMonthlyUsd", label: "AI budget per hotel per month (US$)", hint: "Help chat and document reading. Default for every hotel; set a hotel's own below.", step: 0.5 },
  { key: "overallMonthlyUsd", label: "AI budget for all hotels per month (US$)", hint: "Over this, questions go to the team and documents aren't read.", step: 1 },
];

/** An on/off switch with its explanation. */
function Switch({ id, on, onToggle, title, detail }: { id: string; on: boolean; onToggle: () => void; title: string; detail: string }) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-labelledby={id}
        onClick={onToggle}
        className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sa-accent)] ${
          on ? "bg-[var(--sa-accent)]" : "bg-[var(--sa-border)]"
        }`}
      >
        <span aria-hidden="true" className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${on ? "translate-x-6" : "translate-x-1"}`} />
      </button>
      <div id={id} className="flex flex-col">
        <span className="text-[14px] font-semibold">{title}</span>
        <span className="text-[13px] text-[var(--sa-muted)]">{detail}</span>
      </div>
    </div>
  );
}

function BudgetCell({ hotelId, budget }: { hotelId: string; budget: number | null }) {
  const router = useRouter();
  const [value, setValue] = useState(budget === null ? "" : String(budget));
  const [error, setError] = useState<string | null>(null);

  async function save() {
    const monthlyUsd = value.trim() === "" ? null : Number(value);
    if (monthlyUsd !== null && (!Number.isFinite(monthlyUsd) || monthlyUsd < 0)) {
      setError("Enter an amount, or leave empty for the default.");
      return;
    }
    setError(await request("PUT", "/api/superadmin/supplier-help/budgets", { hotelId, monthlyUsd }));
    router.refresh();
  }

  return (
    <div className="flex items-center gap-2">
      <input
        aria-label="Own monthly budget in US dollars (empty uses the default)"
        className="sa-input w-24"
        inputMode="decimal"
        placeholder="Default"
        value={value}
        onChange={(e) => setValue(e.target.value)}
      />
      <button type="button" className="sa-btn-secondary" onClick={() => void save()}>
        Set
      </button>
      {error && (
        <span role="alert" className="text-[12px] text-[var(--sa-danger,#b42318)]">
          {error}
        </span>
      )}
    </div>
  );
}

export default function SettingsView({ settings, spend, hotels, aiConfigured }: Props) {
  const router = useRouter();
  const [form, setForm] = useState(settings);
  const [emails, setEmails] = useState(settings.notifyEmails.join("\n"));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [addHotel, setAddHotel] = useState("");

  const total = spend.reduce((sum, s) => sum + s.costUsd, 0);
  const hotelName = (id: string | null) => (id ? (hotels.find((h) => h.id === id)?.name ?? id) : "Varna Collective");
  const pricesSet = form.inputUsdPerMillion !== null && form.outputUsdPerMillion !== null;

  async function save() {
    setBusy(true);
    const notifyEmails = emails
      .split(/[\s,;]+/)
      .map((e) => e.trim())
      .filter(Boolean);
    const problem = await request("PUT", "/api/superadmin/supplier-help/settings", { ...form, notifyEmails });
    setBusy(false);
    setMessage(problem ? { ok: false, text: problem } : { ok: true, text: "Saved." });
    if (!problem) router.refresh();
  }

  const price = (key: "inputUsdPerMillion" | "outputUsdPerMillion", label: string) => (
    <label className="flex flex-col gap-1">
      <span className="sa-label">{label}</span>
      <input
        className="sa-input"
        inputMode="decimal"
        value={form[key] ?? ""}
        placeholder="Not set"
        onChange={(e) => {
          const v = e.target.value.trim();
          setForm({ ...form, [key]: v === "" ? null : Number(v) });
        }}
      />
    </label>
  );

  return (
    <div className="flex flex-col gap-6">
      <section className="sa-card flex flex-col gap-4 p-4" aria-labelledby="ai-title">
        <h2 id="ai-title" className="sa-section-title">
          AI
        </h2>
        <Switch
          id="ai-switch-label"
          on={form.aiEnabled}
          onToggle={() => setForm({ ...form, aiEnabled: !form.aiEnabled })}
          title={form.aiEnabled ? "Help chat AI on: the AI answers from the FAQ" : "Help chat AI off"}
          detail={
            form.aiEnabled
              ? "Questions the FAQ covers are answered straight away. Anything else goes to the team, who answer by hand."
              : "Every question goes to the team, who are emailed and answer by hand. Nothing is spent."
          }
        />
        <Switch
          id="reading-switch-label"
          on={form.documentReadingEnabled}
          onToggle={() => setForm({ ...form, documentReadingEnabled: !form.documentReadingEnabled })}
          title={form.documentReadingEnabled ? "Document reading on: the AI fills in answers from uploaded documents" : "Document reading off"}
          detail={
            form.documentReadingEnabled
              ? "Suppliers can have their GST, Udyam and certificates read to fill in answers. They check every one."
              : "Suppliers upload their documents and answer every question themselves. Nothing is spent."
          }
        />
        <p className="text-[12px] text-[var(--sa-muted)]">Changes apply after you press Save settings.</p>
        {!aiConfigured && (
          <p className="sa-info-strip text-[13px]">The AI isn&apos;t set up on the server (no Gemini key or model), so questions go to the team.</p>
        )}
        {form.aiEnabled && !pricesSet && (
          <p className="sa-info-strip text-[13px]">Set both token prices below: the AI stays off until it can count the cost.</p>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          {price("inputUsdPerMillion", "Price per million input tokens (US$)")}
          {price("outputUsdPerMillion", "Price per million output tokens, thinking included (US$)")}
        </div>
        <p className="text-[12px] text-[var(--sa-muted)]">Use the prices of the Gemini model the server uses; they change by model.</p>
      </section>

      <section className="sa-card flex flex-col gap-4 p-4" aria-labelledby="limits-title">
        <h2 id="limits-title" className="sa-section-title">
          Limits
        </h2>
        <div className="grid gap-4 sm:grid-cols-2">
          {NUMBERS.map((n) => (
            <label key={n.key} className="flex flex-col gap-1">
              <span className="sa-label">{n.label}</span>
              <input
                type="number"
                min={0}
                step={n.step}
                className="sa-input"
                value={form[n.key]}
                onChange={(e) => setForm({ ...form, [n.key]: Number(e.target.value) })}
              />
              <span className="text-[12px] text-[var(--sa-muted)]">{n.hint}</span>
            </label>
          ))}
        </div>
      </section>

      <section className="sa-card flex flex-col gap-2 p-4" aria-labelledby="notify-title">
        <h2 id="notify-title" className="sa-section-title">
          Who is emailed about new questions
        </h2>
        <label htmlFor="notify-emails" className="sa-label">
          One address per line
        </label>
        <textarea
          id="notify-emails"
          className="sa-input min-h-[80px]"
          value={emails}
          onChange={(e) => setEmails(e.target.value)}
        />
      </section>

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="sa-btn-primary" disabled={busy} onClick={() => void save()}>
          {busy ? "Saving…" : "Save settings"}
        </button>
        {message && (
          <span role={message.ok ? "status" : "alert"} className="text-[13px]">
            {message.text}
          </span>
        )}
      </div>

      <section className="flex flex-col gap-3" aria-labelledby="spend-title">
        <h2 id="spend-title" className="sa-section-title">
          AI spend this month: {formatUsd(total)} of {formatUsd(settings.overallMonthlyUsd)}
        </h2>
        <div className="overflow-x-auto">
          <table className="sa-table w-full min-w-[640px]">
            <thead>
              <tr>
                <th scope="col">Hotel</th>
                <th scope="col">Questions</th>
                <th scope="col">Documents read</th>
                <th scope="col">Spent</th>
                <th scope="col">Budget</th>
                <th scope="col">Own budget</th>
              </tr>
            </thead>
            <tbody>
              {spend.length === 0 && (
                <tr>
                  <td colSpan={6} className="text-[var(--sa-muted)]">
                    No AI use this month yet.
                  </td>
                </tr>
              )}
              {spend.map((s) => {
                const budget = s.budgetUsd ?? settings.hotelMonthlyUsd;
                const near = budget > 0 && s.costUsd >= budget * 0.8;
                return (
                  <tr key={s.hotelId ?? "none"}>
                    <td>{hotelName(s.hotelId)}</td>
                    <td>
                      {s.questions} ({s.aiQuestions} by AI)
                    </td>
                    <td>{s.documentsRead}</td>
                    <td className={near ? "font-semibold text-[var(--sa-danger,#b42318)]" : ""}>
                      {formatUsd(s.costUsd)}
                      {near && " · 80%+ used"}
                    </td>
                    <td>{formatUsd(budget)}</td>
                    <td>{s.hotelId ? <BudgetCell hotelId={s.hotelId} budget={s.budgetUsd} /> : "Default only"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="budget-hotel" className="sa-label">
            Set a budget for another hotel
          </label>
          <select id="budget-hotel" className="sa-input" value={addHotel} onChange={(e) => setAddHotel(e.target.value)}>
            <option value="">Choose a hotel</option>
            {hotels
              .filter((h) => !spend.some((s) => s.hotelId === h.id))
              .map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name}
                </option>
              ))}
          </select>
          {addHotel && <BudgetCell key={addHotel} hotelId={addHotel} budget={null} />}
        </div>
      </section>
    </div>
  );
}
