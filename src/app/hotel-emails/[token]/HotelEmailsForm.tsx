"use client";

import { useRef, useState } from "react";
import { AlertCircle, CheckCircle2, Download, Loader2, Upload } from "lucide-react";

interface Result {
  updated: number;
  skipped: { row: number; reason: string }[];
}

/** Step 1 download, step 2 fill in, step 3 upload; then what was taken. */
export default function HotelEmailsForm({ token, missing, expiresAt }: { token: string; missing: number; expiresAt: string }) {
  const picker = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);
  const until = new Date(expiresAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  const url = `/api/hotel-emails/${encodeURIComponent(token)}`;

  async function upload(file: File) {
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const form = new FormData();
      form.set("file", file);
      const response = await fetch(url, { method: "POST", body: form });
      const body = (await response.json().catch(() => null)) as (Result & { error?: string }) | null;
      if (!response.ok || !body) throw new Error(body?.error ?? "The file could not be uploaded. Please try again.");
      setResult({ updated: body.updated, skipped: body.skipped });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The file could not be uploaded. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  const button =
    "inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg px-5 text-[16px] font-medium disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#9A4A2E]";

  if (missing === 0 && !result) {
    return (
      <p className="mt-4 text-[16px] leading-relaxed text-[#3D3630]">
        Every supplier has an email now. Thank you, there&apos;s nothing more to do.
      </p>
    );
  }

  return (
    <div className="mt-4 flex flex-col gap-6 text-[16px] leading-relaxed text-[#3D3630]">
      {!result && (
        <p>
          {missing === 1 ? "1 supplier" : `${String(missing)} suppliers`} in your list {missing === 1 ? "has" : "have"} no email, so we can&apos;t invite{" "}
          {missing === 1 ? "it" : "them"} to the Varna assessment yet.
        </p>
      )}

      <ol className="flex flex-col gap-5">
        <li className="flex flex-col gap-2">
          <span><strong>1.</strong> Download the Excel.</span>
          <a href={url} download className={`${button} w-fit border border-[#D9CFC2] bg-white text-[#1E1A16] hover:bg-[#F5F0E8]`}>
            <Download className="h-5 w-5" aria-hidden /> Download the Excel
          </a>
        </li>
        <li>
          <strong>2.</strong> Fill in the <strong>&ldquo;Email (please fill in)&rdquo;</strong> column. Leave the Varna ID column as it is.
        </li>
        <li className="flex flex-col gap-2">
          <span><strong>3.</strong> Upload the filled-in file.</span>
          <input
            ref={picker}
            type="file"
            accept=".xlsx"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void upload(file);
            }}
          />
          <button type="button" disabled={busy} onClick={() => picker.current?.click()} className={`${button} w-fit bg-[#9A4A2E] text-white hover:bg-[#843E26]`}>
            {busy ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : <Upload className="h-5 w-5" aria-hidden />}
            {busy ? "Uploading…" : "Upload the Excel"}
          </button>
        </li>
      </ol>

      <div aria-live="polite">
        {result && (
          <div className="flex items-start gap-2 rounded-lg border border-[#B7D7C0] bg-[#EEF7F0] px-4 py-3 text-[#1F5130]">
            <CheckCircle2 className="mt-1 h-5 w-5 shrink-0" aria-hidden />
            <div>
              <p>
                Thank you. {result.updated === 1 ? "1 email was" : `${String(result.updated)} emails were`} added. The Varna team has been told.
              </p>
              {result.skipped.length > 0 && (
                <>
                  <p className="mt-2">These rows weren&apos;t used. You can fix them and upload the file again:</p>
                  <ul className="mt-1 list-disc pl-5">
                    {result.skipped.slice(0, 20).map((s) => (
                      <li key={s.row}>Row {s.row}: {s.reason}</li>
                    ))}
                  </ul>
                  {result.skipped.length > 20 && <p className="mt-1">…and {result.skipped.length - 20} more.</p>}
                </>
              )}
            </div>
          </div>
        )}
      </div>
      {error && (
        <p role="alert" className="flex items-start gap-2 rounded-lg border border-[#E3B5A8] bg-[#FBEFEB] px-4 py-3 text-[#8A2E17]">
          <AlertCircle className="mt-1 h-5 w-5 shrink-0" aria-hidden />
          <span>{error}</span>
        </p>
      )}

      <p className="text-[14px] text-[#6B6259]">This link works until {until}. You can upload again if you need to correct something.</p>
    </div>
  );
}
