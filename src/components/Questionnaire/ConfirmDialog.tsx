"use client";

import { useEffect, useId, useRef } from "react";

interface Props {
  /** Open while set: the question, e.g. "Remove gst.pdf?". */
  title: string | null;
  /** What else it does, if anything. */
  message?: string | null | undefined;
  confirmLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}

/** A small "are you sure?" pop-up, Cancel focused first. Escape cancels. */
export function ConfirmDialog({ title, message, confirmLabel = "Remove", onConfirm, onCancel }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (title !== null && !dialog.open) dialog.showModal();
    if (title === null && dialog.open) dialog.close();
  }, [title]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={onCancel}
      className="m-auto w-[min(92vw,26rem)] rounded-xl border border-[#E7DFD3] bg-white p-5 text-[#1E1A16] shadow-xl backdrop:bg-black/40"
    >
      {title !== null && (
        <div className="space-y-4">
          <h3 id={titleId} className="break-words text-[17px] font-semibold">
            {title}
          </h3>
          {message ? <p className="text-[15px] leading-relaxed text-[#4A433D]">{message}</p> : null}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button type="button" autoFocus onClick={onCancel} className="inv-btn-secondary !py-2.5">
              Cancel
            </button>
            <button type="button" onClick={onConfirm} className="inv-btn-primary !bg-[#B42318] !py-2.5 hover:!bg-[#912018]">
              {confirmLabel}
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}
