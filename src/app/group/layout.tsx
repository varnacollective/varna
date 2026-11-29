import React from "react";
import GroupSidebar from "@/components/GroupSidebar";
import { getSession } from "@/lib/session";

const ROLE_LABELS: Record<string, string> = { group: "Group account", superadmin: "Superadmin", client: "Hotel account" };

export default async function GroupLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // The signed-in account (pages redirect to login when there is none)
  const session = await getSession();

  return (
    <div className="flex min-h-screen bg-[#FAF8F5] dark:bg-[#121316] text-[#1A1F26] dark:text-[#FAF8F5] transition-colors duration-300 font-sans">
      {/* ── Persistent Group Sidebar ─────────────────────────────────────────── */}
      <GroupSidebar
        userName={session?.clientName ?? ""}
        userRole={session ? ROLE_LABELS[session.role] ?? "" : ""}
        groupName={session?.parentGroup ?? ""}
      />

      {/* ── Dynamic Child Route Content Area ─────────────────────────────────── */}
      <div className="varna-grp-main flex-1 flex flex-col min-w-0">
        <main className="flex-1">{children}</main>
      </div>
    </div>
  );
}
