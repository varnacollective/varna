"use client";

import { useEffect, useId, useState, type SyntheticEvent } from "react";
import { useRouter } from "next/navigation";
import { Lock, MailCheck } from "lucide-react";

interface Props {
  slug: string;
  enterpriseName: string;
  /** The hotel that asked for the assessment, if any. */
  hotelName: string | null;
  /** The invited address, masked (e.g. "s****@example.com"). */
  maskedEmail: string;
}

type Step = "start" | "code";

/** Seconds before another code can be asked for (the server allows one a minute). */
const RESEND_SECONDS = 60;

const HEADING_STYLE = { fontFamily: "var(--font-serif)" } as const;

async function post(url: string, body: unknown): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (res.ok) return { ok: true };
    const data = (await res.json().catch(() => ({}))) as { error?: unknown };
    return { ok: false, error: typeof data.error === "string" ? data.error : "Something went wrong. Please try again." };
  } catch {
    return { ok: false, error: "No connection. Please check your internet and try again." };
  }
}

function Steps({ current }: { current: 1 | 2 }) {
  const steps = ["Get a code by email", "Enter the code", "Fill in the assessment"];
  return (
    <ol className="grid grid-cols-3 gap-2 text-center" aria-label="How signing in works">
      {steps.map((label, i) => {
        const n = i + 1;
        const done = n < current;
        const active = n === current;
        return (
          <li key={label} className="flex flex-col items-center gap-1.5" aria-current={active ? "step" : undefined}>
            <span
              className={`flex h-8 w-8 items-center justify-center rounded-full border text-sm font-semibold ${
                active
                  ? "border-[#9A4A2E] bg-[#9A4A2E] text-white"
                  : done
                    ? "border-[#2D7D46] bg-[#2D7D46] text-white"
                    : "border-[#D6CCBF] bg-white text-[#6B6259]"
              }`}
            >
              {done ? "✓" : n}
            </span>
            <span className={`text-[13px] leading-tight ${active ? "font-semibold text-[#1E1A16]" : "text-[#6B6259]"}`}>
              {label}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** Sign-in for suppliers: a code is emailed to the invited address. */
export default function SupplierLogin({ slug, enterpriseName, hotelName, maskedEmail }: Props) {
  const router = useRouter();
  const codeId = useId();
  const [step, setStep] = useState<Step>("start");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [wait, setWait] = useState(0);
  const base = `/api/invitation/${encodeURIComponent(slug)}/login`;

  useEffect(() => {
    if (wait <= 0) return;
    const timer = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  async function sendCode() {
    setBusy(true);
    setError(null);
    const result = await post(`${base}/send`, {});
    setBusy(false);
    if (!result.ok) {
      setError(result.error ?? null);
      return;
    }
    setStep("code");
    setCode("");
    setWait(RESEND_SECONDS);
  }

  async function verify(event: SyntheticEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const result = await post(`${base}/verify`, { code });
    if (!result.ok) {
      setBusy(false);
      setError(result.error ?? null);
      return;
    }
    router.refresh();
  }

  const codeReady = code.replace(/\s/g, "").length === 6;

  return (
    <div className="mx-auto flex max-w-md flex-col gap-5 py-2 sm:py-8">
      <div className="space-y-2 text-center">
        <p className="text-[15px] leading-relaxed text-[#6B6259]">
          {hotelName ? (
            <>
              <strong className="text-[#1E1A16]">{hotelName}</strong> has asked{" "}
              <strong className="text-[#1E1A16]">{enterpriseName}</strong> for a sustainability assessment.
            </>
          ) : (
            <>
              Varna Collective has asked <strong className="text-[#1E1A16]">{enterpriseName}</strong> for a sustainability
              assessment.
            </>
          )}
        </p>
      </div>

      <div className="inv-card space-y-6 p-5 sm:p-8">
        <div className="space-y-3 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-[#E7DFD3] bg-[#FAF7F2] text-[#9A4A2E]">
            {step === "start" ? <Lock className="h-6 w-6" aria-hidden="true" /> : <MailCheck className="h-6 w-6" aria-hidden="true" />}
          </div>
          <h1 className="text-[28px] font-normal leading-tight text-[#1E1A16]" style={HEADING_STYLE}>
            {step === "start" ? "Sign in to your assessment" : "Check your email"}
          </h1>
          <p className="text-[15px] leading-relaxed text-[#4A433D]">
            {step === "start" ? (
              <>
                We&apos;ll email a 6-digit code to <strong className="text-[#1E1A16]">{maskedEmail}</strong> to keep your
                information safe.
              </>
            ) : (
              <>
                We sent a 6-digit code to <strong className="text-[#1E1A16]">{maskedEmail}</strong>. It can take a minute
                to arrive; check your spam folder too.
              </>
            )}
          </p>
        </div>

        <Steps current={step === "start" ? 1 : 2} />

        {error && (
          <p role="alert" className="rounded-lg bg-[#FDECEA] px-3 py-2 text-center text-[15px] text-[#B42318]">
            {error}
          </p>
        )}

        {step === "start" ? (
          <button
            type="button"
            onClick={() => void sendCode()}
            disabled={busy}
            className="inv-btn-primary w-full py-3.5 text-base font-medium disabled:opacity-60"
          >
            {busy ? "Sending the code…" : "Email me a code"}
          </button>
        ) : (
          <form onSubmit={(e) => void verify(e)} className="space-y-4">
            <div className="space-y-2">
              <label htmlFor={codeId} className="block text-[15px] font-medium text-[#1E1A16]">
                Enter the 6-digit code
              </label>
              <input
                id={codeId}
                className="inv-input w-full py-3 text-center text-2xl tracking-[0.4em]"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9 ]*"
                maxLength={7}
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
                autoFocus
              />
            </div>
            <button
              type="submit"
              disabled={busy || !codeReady}
              className="inv-btn-primary w-full py-3.5 text-base font-medium disabled:opacity-60"
            >
              {busy ? "Checking…" : "Sign in"}
            </button>
            <button
              type="button"
              onClick={() => void sendCode()}
              disabled={busy || wait > 0}
              className="inv-btn-ghost w-full py-2.5 text-[15px] disabled:opacity-60"
            >
              {wait > 0 ? `Send a new code in ${String(wait)}s` : "Send a new code"}
            </button>
          </form>
        )}

        <p className="text-center text-[14px] leading-relaxed text-[#6B6259]">
          The code works for 10 minutes. After signing in, you stay signed in on this device.
        </p>
      </div>
    </div>
  );
}
