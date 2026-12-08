"use client";

import { useEffect, useRef, useState, type SubmitEvent } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Loader2, MoreHorizontal, X } from "lucide-react";
import { errorFrom } from "./read-stream";

/** The "⋯" next to the hotel's buttons: see and change the hotel's contact email. */
export default function HotelContactButton({ hotelId, hotelName, contactEmail }: { hotelId: string; hotelName: string; contactEmail: string | null }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className="sa-btn-secondary cursor-pointer"
        aria-haspopup="dialog"
        aria-label={`Hotel contact email${contactEmail ? `: ${contactEmail}` : " (not set)"}`}
        title="Hotel contact email"
        onClick={() => setOpen(true)}
      >
        <MoreHorizontal className="h-4 w-4" aria-hidden />
      </button>
      {open && <ContactDialog hotelId={hotelId} hotelName={hotelName} contactEmail={contactEmail} onClose={() => setOpen(false)} />}
    </>
  );
}

function ContactDialog({ hotelId, hotelName, contactEmail, onClose }: { hotelId: string; hotelName: string; contactEmail: string | null; onClose: () => void }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [email, setEmail] = useState(contactEmail ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);

  async function save(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const response = await fetch("/api/superadmin/list-uploads/hotel-contact", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ hotel: hotelId, email: email.trim() || null }),
      });
      if (!response.ok) throw new Error(await errorFrom(response));
      router.refresh();
      dialog.current?.close();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The email could not be saved.");
      setSaving(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      onCancel={(e) => {
        if (saving) e.preventDefault();
      }}
      aria-labelledby="hotel-contact-title"
      className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-md overflow-auto rounded-[var(--sa-radius-lg)] border border-[var(--sa-border)] bg-[var(--sa-white)] p-0 text-[var(--sa-ink)] shadow-[var(--sa-shadow-lg)] backdrop:bg-[rgba(30,26,22,0.4)] backdrop:backdrop-blur-[2px]"
    >
      <form onSubmit={(e) => void save(e)} className="flex flex-col gap-4 p-5 sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="hotel-contact-title" className="sa-section-title">Hotel contact email</h2>
            <p className="mt-1 text-[13px] text-[var(--sa-muted)]">“Send list to hotel” emails {hotelName} here.</p>
          </div>
          <button
            type="button"
            onClick={() => dialog.current?.close()}
            disabled={saving}
            aria-label="Close"
            className="cursor-pointer disabled:cursor-not-allowed! rounded p-1 text-[var(--sa-muted)] hover:bg-[var(--sa-sand)]"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="hotel-contact-email" className="sa-label">Contact email</label>
          <input
            id="hotel-contact-email"
            type="email"
            className="sa-input"
            autoComplete="off"
            autoFocus
            maxLength={254}
            placeholder="name@hotel.com"
            value={email}
            disabled={saving}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>

        {error && (
          <p role="alert" className="flex items-start gap-2 rounded-[var(--sa-radius-sm)] border border-[var(--sa-danger)] bg-[var(--sa-danger-tint)] px-3 py-2 text-[13px] text-[var(--sa-danger-fg)]">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <span>{error}</span>
          </p>
        )}

        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className="cursor-pointer disabled:cursor-not-allowed! sa-btn-secondary" disabled={saving} onClick={() => dialog.current?.close()}>
            Cancel
          </button>
          <button type="submit" className="cursor-pointer disabled:cursor-not-allowed! sa-btn-primary disabled:opacity-50" disabled={saving}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Save
          </button>
        </div>
      </form>
    </dialog>
  );
}
