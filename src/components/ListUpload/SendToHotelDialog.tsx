"use client";

import { useEffect, useRef, useState } from "react";
import { AlertCircle, Loader2, Send, X } from "lucide-react";
import { errorFrom } from "./read-stream";

interface Props {
  hotelId: string;
  hotelName: string;
  contactEmail: string;
  missing: number;
  onSent: (sentTo: string) => void;
  onClose: () => void;
}

/** Confirms, then emails the hotel's contact a link to fill in the missing emails. */
export default function SendToHotelDialog({ hotelId, hotelName, contactEmail, missing, onSent, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);

  async function send() {
    setSending(true);
    setError(null);
    try {
      const response = await fetch("/api/superadmin/list-uploads/missing-emails/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ hotel: hotelId }),
      });
      if (!response.ok) throw new Error(await errorFrom(response));
      const { sentTo } = (await response.json()) as { sentTo: string };
      onSent(sentTo);
      dialog.current?.close();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The email could not be sent.");
      setSending(false);
    }
  }

  const suppliers = missing === 1 ? "1 supplier" : `${String(missing)} suppliers`;
  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      onCancel={(e) => {
        if (sending) e.preventDefault();
      }}
      aria-labelledby="send-hotel-title"
      className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-md overflow-auto rounded-[var(--sa-radius-lg)] border border-[var(--sa-border)] bg-[var(--sa-white)] p-0 text-[var(--sa-ink)] shadow-[var(--sa-shadow-lg)] backdrop:bg-[rgba(30,26,22,0.4)] backdrop:backdrop-blur-[2px]"
    >
      <div className="flex flex-col gap-4 p-5 sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <h2 id="send-hotel-title" className="sa-section-title">Send the missing emails list to {hotelName}?</h2>
          <button
            type="button"
            onClick={() => dialog.current?.close()}
            disabled={sending}
            aria-label="Close"
            className="cursor-pointer disabled:cursor-not-allowed! rounded p-1 text-[var(--sa-muted)] hover:bg-[var(--sa-sand)]"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        </div>
        <p className="text-[14px] text-[var(--sa-ink)]">
          <strong>{contactEmail}</strong> gets an email with a link. They sign in with a code sent to the same address, download the Excel of the{" "}
          {suppliers} with no email, fill it in and upload it. The emails are added straight away and the team gets an email to check them. The link works for 30 days.
        </p>

        {error && (
          <p role="alert" className="flex items-start gap-2 rounded-[var(--sa-radius-sm)] border border-[var(--sa-danger)] bg-[var(--sa-danger-tint)] px-3 py-2 text-[13px] text-[var(--sa-danger-fg)]">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <span>{error}</span>
          </p>
        )}

        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className="cursor-pointer disabled:cursor-not-allowed! sa-btn-secondary" disabled={sending} onClick={() => dialog.current?.close()}>
            Cancel
          </button>
          <button type="button" className="cursor-pointer disabled:cursor-not-allowed! sa-btn-primary disabled:opacity-50" disabled={sending} onClick={() => void send()}>
            {sending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Send className="h-4 w-4" aria-hidden />} Send
          </button>
        </div>
      </div>
    </dialog>
  );
}
