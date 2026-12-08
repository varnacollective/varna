"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, Download, Loader2, Send, Upload } from "lucide-react";
import type { LatestRequest } from "@/lib/list-uploads/hotel-request-service";
import type { AppliedEmails } from "@/lib/list-uploads/missing-emails";
import SendToHotelDialog from "./SendToHotelDialog";
import { errorFrom } from "./read-stream";

/** "Send list to hotel": only for a real hotel. */
interface HotelSend {
  name: string;
  contactEmail: string | null;
  latest: LatestRequest | null;
}

function shortDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

/**
 * The missing-emails Excel for a hotel: export it to send to the hotel, and
 * take it back once the hotel has filled in the emails.
 */
export default function MissingEmails({ hotelId, missing, send }: { hotelId: string; missing: number; send?: HotelSend }) {
  const router = useRouter();
  const picker = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<{ ok: true; applied: AppliedEmails } | { ok: false; error: string } | null>(null);

  async function upload(file: File) {
    setBusy(true);
    setOutcome(null);
    try {
      const form = new FormData();
      form.set("file", file);
      const response = await fetch("/api/superadmin/list-uploads/missing-emails", { method: "POST", body: form });
      if (!response.ok) throw new Error(await errorFrom(response));
      setOutcome({ ok: true, applied: (await response.json()) as AppliedEmails });
      router.refresh();
    } catch (caught) {
      setOutcome({ ok: false, error: caught instanceof Error ? caught.message : "The file could not be read." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        {/* Always shown, so it can be found; greyed out while there is nothing to export. */}
        {missing > 0 ? (
          <a href={`/api/superadmin/list-uploads/missing-emails?hotel=${encodeURIComponent(hotelId)}`} download className="sa-btn-secondary">
            <Download className="h-4 w-4" aria-hidden /> Export missing emails ({missing})
          </a>
        ) : (
          <button type="button" className="sa-btn-secondary cursor-not-allowed! opacity-50" disabled title="Every supplier of this hotel has an email.">
            <Download className="h-4 w-4" aria-hidden /> Export missing emails (0)
          </button>
        )}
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
        <button type="button" className="sa-btn-secondary cursor-pointer disabled:cursor-not-allowed! disabled:opacity-50" disabled={busy} onClick={() => picker.current?.click()}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Upload className="h-4 w-4" aria-hidden />} Add returned emails
        </button>
        {send && (
          <button
            type="button"
            className="sa-btn-secondary cursor-pointer disabled:cursor-not-allowed! disabled:opacity-50"
            disabled={!send.contactEmail || missing === 0}
            aria-describedby={`send-hint-${hotelId}`}
            onClick={() => setConfirming(true)}
          >
            <Send className="h-4 w-4" aria-hidden /> Send list to hotel
          </button>
        )}
      </div>
      {send && (
        <p id={`send-hint-${hotelId}`} className="text-[12px] text-[var(--sa-muted)]">
          {sentTo
            ? `Sent to ${sentTo}. The team gets an email when the hotel uploads it back.`
            : !send.contactEmail
              ? "To send the list to the hotel, add its contact email first (the ⋯ button at the top)."
              : send.latest
                ? send.latest.returnedAt
                  ? `Hotel sent it back on ${shortDate(send.latest.returnedAt)}: ${String(send.latest.updated ?? 0)} email${send.latest.updated === 1 ? "" : "s"} added${send.latest.skipped ? `, ${String(send.latest.skipped)} skipped` : ""}.`
                  : `Sent to ${send.latest.sentTo} on ${shortDate(send.latest.sentAt)}, not sent back yet.`
                : `“Send list to hotel” emails ${send.contactEmail} a link to fill in the missing emails.`}
        </p>
      )}
      {confirming && send?.contactEmail && (
        <SendToHotelDialog
          hotelId={hotelId}
          hotelName={send.name}
          contactEmail={send.contactEmail}
          missing={missing}
          onSent={(to) => {
            setSentTo(to);
            router.refresh();
          }}
          onClose={() => setConfirming(false)}
        />
      )}
      {outcome && (
        <p
          role={outcome.ok ? "status" : "alert"}
          className={`flex items-start gap-2 rounded-[var(--sa-radius-sm)] border px-3 py-2 text-[13px] ${
            outcome.ok
              ? "border-[var(--sa-success)] bg-[var(--sa-success-tint)] text-[var(--sa-success-fg)]"
              : "border-[var(--sa-danger)] bg-[var(--sa-danger-tint)] text-[var(--sa-danger-fg)]"
          }`}
        >
          {outcome.ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> : <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />}
          <span>
            {outcome.ok
              ? `${String(outcome.applied.updated.length)} email${outcome.applied.updated.length === 1 ? "" : "s"} added.` +
                (outcome.applied.skipped.length > 0
                  ? ` ${String(outcome.applied.skipped.length)} row${outcome.applied.skipped.length === 1 ? "" : "s"} skipped: ${outcome.applied.skipped
                      .slice(0, 3)
                      .map((s) => `row ${String(s.row)} (${s.reason})`)
                      .join("; ")}${outcome.applied.skipped.length > 3 ? "…" : ""}`
                  : "")
              : outcome.error}
          </span>
        </p>
      )}
    </div>
  );
}
