"use client";

import { useState } from "react";
import ActionCard from "./ActionCard";
import type { ChatActionRow } from "@/lib/chat/types";

/** The action card on its own page: Confirm or Cancel a send prepared in claude.ai. */
export default function ConfirmSend({ action: initial }: { action: ChatActionRow }) {
  const [action, setAction] = useState(initial);
  const [error, setError] = useState<string | null>(null);

  async function act(what: "confirm" | "cancel" | "undo") {
    setError(null);
    const response = await fetch(`/api/superadmin/chat/actions/${action.id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ do: what }),
    });
    const body = (await response.json().catch(() => null)) as { action?: ChatActionRow; error?: string } | null;
    if (!response.ok || !body?.action) {
      setError(body?.error ?? `Something went wrong (${String(response.status)}).`);
      return;
    }
    setAction(body.action);
  }

  return (
    <div className="flex flex-col gap-2">
      <ActionCard action={action} onAct={act} />
      {error && (
        <p role="alert" className="text-[13px] text-[var(--sa-danger-fg)]">
          {error}
        </p>
      )}
    </div>
  );
}
