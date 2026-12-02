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

  const intro = hotelName ? (
    <>
      <strong className="text-[#1E1A16]">{hotelName}</strong> has asked <strong className="text-[#1E1A16]">{enterpriseName}</strong> for
      a sustainability assessment.
    </>
  ) : (
    <>
      Varna Collective has asked <strong className="text-[#1E1A16]">{enterpriseName}</strong> for a sustainability assessment.
    </>
  );

  return (
    // Fills the space between header and footer, with the card in the middle.
    <div className="flex flex-1 items-center justify-center">
      <div className="w-full max-w-[460px] space-y-6 rounded-2xl border border-[#E7DFD3] bg-white p-6 shadow-sm sm:p-8">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#FAF7F2] text-[#9A4A2E]">
            {step === "start" ? <Lock className="h-5 w-5" aria-hidden="true" /> : <MailCheck className="h-5 w-5" aria-hidden="true" />}
          </span>
          <h1 className="text-[26px] font-semibold normal-case leading-tight tracking-normal text-[#1E1A16]">
            {step === "start" ? "Sign in" : "Enter your code"}
          </h1>
        </div>

        <p className="text-[17px] leading-relaxed text-[#4A433D]">
          {step === "start" ? (
            <>
              {intro} We&apos;ll email a 6-digit code to <strong className="text-[#1E1A16]">{maskedEmail}</strong>.
            </>
          ) : (
            <>
              We sent it to <strong className="text-[#1E1A16]">{maskedEmail}</strong>. If you don&apos;t see it in a minute,
              check your spam folder.
            </>
          )}
        </p>

        {error && (
          <p role="alert" className="rounded-lg bg-[#FDECEA] px-3 py-2 text-[16px] text-[#B42318]">
            {error}
          </p>
        )}

        {step === "start" ? (
          <button
            type="button"
            onClick={() => void sendCode()}
            disabled={busy}
            className="inv-btn-primary w-full !py-3.5 !text-[17px] font-medium disabled:opacity-60"
          >
            {busy ? "Sending…" : "Email me a code"}
          </button>
        ) : (
          <form onSubmit={(e) => void verify(e)} className="space-y-3">
            <label htmlFor={codeId} className="sr-only">
              6-digit code
            </label>
            <input
              id={codeId}
              className="inv-input w-full py-3 text-center text-2xl tracking-[0.4em]"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9 ]*"
              maxLength={7}
              placeholder="······"
              required
              value={code}
              onChange={(e) => setCode(e.target.value)}
              autoFocus
            />
            <button
              type="submit"
              disabled={busy || !codeReady}
              className="inv-btn-primary w-full !py-3.5 !text-[17px] font-medium disabled:opacity-60"
            >
              {busy ? "Checking…" : "Sign in"}
            </button>
            <button
              type="button"
              onClick={() => void sendCode()}
              disabled={busy || wait > 0}
              className="w-full py-1.5 text-[16px] text-[#9A4A2E] underline-offset-2 hover:underline disabled:text-[#6B6259] disabled:no-underline"
            >
              {wait > 0 ? `Send a new code in ${String(wait)}s` : "Send a new code"}
            </button>
          </form>
        )}

        <p className="text-[15px] leading-relaxed text-[#6B6259]">The code works for 10 minutes. You&apos;ll stay signed in on this device.</p>
      </div>
    </div>
  );
}
