import React from "react";
import { createAdminClient } from "@/utils/supabase/admin";
import { Mail } from "lucide-react";
import InvitationsClientView from "./InvitationsClientView";
import { reminderViews } from "@/lib/reminders/server";
import { summarise, type ReminderSummary } from "@/lib/reminders/schedule";

export const revalidate = 0;

export default async function PartnerInvitationsPage() {
  const supabase = createAdminClient();

  const [invitationsRes, clientsRes] = await Promise.all([
    supabase
      .from("partner_invitations")
      .select("*")
      .order("created_at", { ascending: false }),
    supabase
      .from("client_master")
      .select("id:client_id, name:client_name")
      .order("client_name"),
  ]);

  const invitations = invitationsRes.data || [];
  const clients = clientsRes.data || [];

  // Where each invitation's reminders stand. The page still works without them.
  const reminders: Record<string, ReminderSummary> = {};
  try {
    const views = await reminderViews(supabase, invitations.map((inv: { id: string }) => inv.id), new Date());
    for (const [id, view] of views) reminders[id] = summarise(view);
  } catch (err) {
    console.error("[reminders] Reading for the Invitations page failed:", err instanceof Error ? err.message : err);
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
      {/* Page Header */}
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "16px",
          borderBottom: "1px solid var(--sa-border)",
          paddingBottom: "16px",
        }}
      >
        <div>
          <div className="flex items-center gap-2 mb-1">
            <Mail className="w-5 h-5" style={{ color: "var(--sa-accent)" }} />
            <h1 className="sa-page-title">Partner Invitations</h1>
          </div>
          <p style={{ fontSize: "13px", color: "var(--sa-muted)", marginTop: "4px" }}>
            Track invitation links, send batches, manage expiry timelines, and view completion rates.
          </p>
        </div>
      </div>

      <InvitationsClientView
        initialInvitations={invitations}
        clients={clients}
        reminders={reminders}
      />
    </div>
  );
}
