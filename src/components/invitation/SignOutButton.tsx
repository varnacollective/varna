"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";

/** "Sign out" in the supplier pages' header. */
export default function SignOutButton({ slug }: { slug: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function signOut() {
    setBusy(true);
    setFailed(false);
    try {
      const res = await fetch(`/api/invitation/${encodeURIComponent(slug)}/login/signout`, { method: "POST" });
      if (!res.ok) throw new Error("sign out failed");
      router.refresh();
    } catch {
      setFailed(true);
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      onClick={() => void signOut()}
      disabled={busy}
      className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[14px] text-[#6B6259] hover:bg-[#FAF7F2] hover:text-[#1E1A16] disabled:opacity-60"
    >
      <LogOut className="h-4 w-4" aria-hidden="true" />
      {busy ? "Signing out…" : failed ? "Couldn't sign out — try again" : "Sign out"}
    </button>
  );
}
