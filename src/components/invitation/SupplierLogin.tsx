"use client";

import { useId, useState, type SyntheticEvent } from "react";
import { useRouter } from "next/navigation";
import { Lock } from "lucide-react";

interface Props {
  slug: string;
  enterpriseName: string;
  /** The invited address, masked (e.g. "s****@example.com"). */
  maskedEmail: string;
}

type Step = "start" | "code";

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
export default function SupplierLogin({ slug, enterpriseName, maskedEmail }: Props) {
  const router = useRouter();
  const codeId = useId();
  const [step, setStep] = useState<Step>("start");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const base = `/api/invitation/${encodeURIComponent(slug)}/login`;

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
    setNotice(`We've emailed a 6-digit code to ${maskedEmail}.`);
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

  return (
    <div className="py-8 sm:py-12 max-w-md mx-auto">
      <div className="inv-card p-6 sm:p-8 space-y-6">
        <div className="space-y-3 text-center">
          <div className="w-12 h-12 rounded-full bg-[#FAF7F2] border border-[#E7DFD3] text-[#9A4A2E] flex items-center justify-center mx-auto">
            <Lock className="w-6 h-6" aria-hidden="true" />
          </div>
          <h1 className="text-2xl sm:text-3xl font-serif text-[#1E1A16] font-normal">Sign in to your assessment</h1>
          <p className="text-sm text-[#6B6259] leading-relaxed">
            To keep <strong className="text-[#1E1A16]">{enterpriseName}</strong>&apos;s information safe, we&apos;ll email
            a sign-in code to <strong className="text-[#1E1A16]">{maskedEmail}</strong>.
          </p>
        </div>

        <div aria-live="polite" className="space-y-2">
          {notice && step === "code" && <p className="text-sm text-[#2D7D46] text-center">{notice}</p>}
          {error && (
            <p role="alert" className="text-sm text-[#B42318] text-center">
              {error}
            </p>
          )}
        </div>

        {step === "start" ? (
          <button
            type="button"
            onClick={() => void sendCode()}
            disabled={busy}
            className="inv-btn-primary w-full py-3 text-sm font-medium disabled:opacity-60"
          >
            {busy ? "Sending…" : "Email me a code"}
          </button>
        ) : (
          <form onSubmit={(e) => void verify(e)} className="space-y-4">
            <div className="space-y-2">
              <label htmlFor={codeId} className="block text-sm font-medium text-[#1E1A16]">
                6-digit code
              </label>
              <input
                id={codeId}
                className="inv-input w-full text-center text-xl tracking-[0.4em]"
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
              disabled={busy || code.replace(/\s/g, "").length !== 6}
              className="inv-btn-primary w-full py-3 text-sm font-medium disabled:opacity-60"
            >
              {busy ? "Checking…" : "Sign in"}
            </button>
            <button
              type="button"
              onClick={() => void sendCode()}
              disabled={busy}
              className="inv-btn-ghost w-full py-2 text-sm disabled:opacity-60"
            >
              Send a new code
            </button>
          </form>
        )}

        <p className="text-xs text-[#6B6259] text-center leading-relaxed">
          The code works for 10 minutes. You&apos;ll stay signed in on this device.
        </p>
      </div>
    </div>
  );
}
