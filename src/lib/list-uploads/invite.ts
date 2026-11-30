import "server-only";
import { createInvitation, type InvitationOutcome } from "@/lib/invitations/create-invitation";
import { createAdminClient } from "@/utils/supabase/admin";
import { getReviewSupplier, getUpload } from "./queries";
import { greetingName } from "./review-row";

/**
 * Preview or send the invitation for one approved supplier of a list. Used by
 * the invite route and by the chat assistant (after the user confirms).
 * "send" only queues the email: the caller starts the outbox worker.
 */
export async function inviteSupplier(
  uploadId: string,
  supplierId: string,
  action: "preview" | "send",
  { userId, origin }: { userId: string; origin: string },
): Promise<InvitationOutcome> {
  const fail = (status: number, error: string): InvitationOutcome => ({ ok: false, status, body: { error } });
  const [upload, supplier] = await Promise.all([getUpload(uploadId), getReviewSupplier(uploadId, supplierId)]);
  if (!upload || !supplier) return fail(404, "Supplier not found.");
  if (supplier.decision !== "approved") return fail(400, "Approve the supplier first.");
  if (supplier.invitation_id) return fail(409, "Already invited.");
  if (!supplier.company_name || !supplier.email) return fail(400, "A company name and email are needed.");

  const outcome = await createInvitation(
    {
      enterprise_name: supplier.company_name,
      brand_name: supplier.brand_name,
      contact_person: greetingName(supplier),
      contact_email: supplier.email,
      phone: supplier.phone,
      state: supplier.state,
      category: supplier.category,
      client_id: upload.clientId,
      source: upload.source === "manual" ? "manual" : "bulk_upload",
    },
    { action, createdBy: userId, origin },
  );

  // Keep the link even when only the email failed, so it is never invited twice.
  const invitationId = outcome.ok
    ? outcome.kind === "created" ? outcome.body.invitation_id : null
    : typeof outcome.body.invitation_id === "string" ? outcome.body.invitation_id : null;
  if (invitationId) {
    await createAdminClient()
      .from("list_upload_suppliers")
      .update({
        invitation_id: invitationId,
        partner_supplier_id: outcome.ok && outcome.kind === "created" ? outcome.body.supplier_id : null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", supplierId);
  }
  return outcome;
}
