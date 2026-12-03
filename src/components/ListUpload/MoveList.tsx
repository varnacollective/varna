"use client";

import { useEffect, useRef, useState, type SubmitEvent } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowRightLeft, Loader2, X } from "lucide-react";
import { hotelChoices, NO_HOTEL, type HotelOption } from "@/lib/list-uploads/hotels";
import { errorFrom } from "./read-stream";

interface Props {
  listId: string;
  /** The list's hotel code, or null for Varna Collective. */
  current: string | null;
  hotels: HotelOption[];
}

/** Move a list to another hotel (or Varna Collective). Not offered once suppliers are invited. */
export default function MoveList({ listId, current, hotels }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="sa-btn-secondary cursor-pointer" onClick={() => setOpen(true)}>
        <ArrowRightLeft className="h-4 w-4" aria-hidden /> Move to another hotel
      </button>
      {open && <MoveDialog listId={listId} current={current} hotels={hotels} onClose={() => setOpen(false)} />}
    </>
  );
}

function MoveDialog({ listId, current, hotels, onClose }: Props & { onClose: () => void }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const choices = hotelChoices(hotels).filter((h) => h.id !== (current ?? NO_HOTEL));
  const [choice, setChoice] = useState(choices[0]?.id ?? "");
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
      const response = await fetch(`/api/superadmin/list-uploads/${listId}/move`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ hotelId: choice }),
      });
      if (!response.ok) throw new Error(await errorFrom(response));
      dialog.current?.close();
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The list could not be moved.");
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
      aria-labelledby="move-list-title"
      className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-md overflow-auto rounded-[var(--sa-radius-lg)] border border-[var(--sa-border)] bg-[var(--sa-white)] p-0 text-[var(--sa-ink)] shadow-[var(--sa-shadow-lg)] backdrop:bg-[rgba(30,26,22,0.4)] backdrop:backdrop-blur-[2px]"
    >
      <form onSubmit={(e) => void save(e)} className="flex flex-col gap-4 p-5 sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="move-list-title" className="sa-section-title">Move this list</h2>
            <p className="mt-1 text-[13px] text-[var(--sa-muted)]">Its suppliers move with it and are checked again against the new hotel’s suppliers.</p>
          </div>
          <button
            type="button"
            onClick={() => dialog.current?.close()}
            disabled={saving}
            aria-label="Close"
            className="cursor-pointer rounded p-1 text-[var(--sa-muted)] hover:bg-[var(--sa-sand)] disabled:cursor-not-allowed!"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="move-hotel" className="sa-label">Hotel</label>
          <select id="move-hotel" className="sa-input" value={choice} disabled={saving} onChange={(e) => setChoice(e.target.value)}>
            {choices.map((h) => (
              <option key={h.id} value={h.id}>
                {h.name}
              </option>
            ))}
          </select>
        </div>
        {error && (
          <p role="alert" className="flex items-start gap-2 rounded-[var(--sa-radius-sm)] border border-[var(--sa-danger)] bg-[var(--sa-danger-tint)] px-3 py-2 text-[13px] text-[var(--sa-danger-fg)]">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <span>{error}</span>
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className="sa-btn-secondary cursor-pointer disabled:cursor-not-allowed!" disabled={saving} onClick={() => dialog.current?.close()}>
            Cancel
          </button>
          <button type="submit" className="sa-btn-primary cursor-pointer disabled:cursor-not-allowed! disabled:opacity-50" disabled={saving || !choice}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Move
          </button>
        </div>
      </form>
    </dialog>
  );
}
