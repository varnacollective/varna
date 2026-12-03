import "server-only";
import { createAdminClient } from "@/utils/supabase/admin";
import { generatePartnerSlug } from "@/lib/slug";
import { generateInvitationEmail } from "@/lib/email/invitation-template";
import { queueEmail } from "@/lib/email-outbox/queue";
import { latestAssessment, type PastAssessment } from "@/lib/existing-suppliers/lookup";

/**
 * Invite one supplier: create the supplier, link it to the hotel, create the
 * invitation, queue the email, and record it. Every supplier comes this way,
 * after review, whether it was in an uploaded list or added by hand.
 *
 * A supplier whose email has already submitted an assessment (for any
 * hotel) gets the existing-supplier email, and on the form can copy their
 * latest answers. Never the normal invite.
 *
 * "preview" only renders the email; "save" stores it unsent; "send" also
 * queues the email. The outbox worker sends it and marks the invitation
 * "sent" only once the mail server has accepted it.
 */

export type InvitationAction = "send" | "preview" | "save";

/** Comes from request bodies, so the required fields are checked here too. */
export interface InvitationInput {
  enterprise_name?: string | null;
  brand_name?: string | null;
  contact_person?: string | null;
  contact_email?: string | null;
  phone?: string | null;
  client_id?: string | null;
  category?: string | null;
  state?: string | null;
  personal_note?: string | null;
  validity_days?: number | string | null;
  /** Where the supplier came from (partner_suppliers.source). */
  source?: "manual" | "bulk_upload";
}

export interface InvitationContext {
  action: InvitationAction;
  createdBy: string;
  /** Origin of the request, used when no site URL is configured. */
  origin: string;
}

/** Which email the supplier gets: the normal invite, or the existing-supplier one. */
export type EmailKind = "new" | "existing";

export interface InvitationPreview {
  email_kind: EmailKind;
  preview_html: string;
  invitation_url: string;
  slug: string;
  subject: string;
}

export interface InvitationCreated {
  slug: string;
  invitation_url: string;
  /** "queued": the email is waiting in the outbox; "pending": saved, no email. */
  status: "queued" | "pending";
  email_kind: EmailKind;
  supplier_id: string;
  invitation_id: string;
}

export type InvitationOutcome =
  | { ok: true; kind: "preview"; body: InvitationPreview }
  | { ok: true; kind: "created"; body: InvitationCreated }
  | { ok: false; status: number; body: { error: string } & Record<string, unknown> };

const failure = (status: number, error: string, extra: Record<string, unknown> = {}): InvitationOutcome => ({
  ok: false,
  status,
  body: { error, ...extra },
});

export async function createInvitation(
  input: InvitationInput,
  { action, createdBy, origin }: InvitationContext,
): Promise<InvitationOutcome> {
  const {
    enterprise_name,
    brand_name = null,
    contact_person,
    contact_email,
    phone = null,
    client_id = null,
    category = null,
    state = null,
    personal_note = null,
    validity_days = 30,
    source = "manual",
  } = input;

  if (!enterprise_name?.trim()) {
    return failure(400, "Enterprise legal name is required.");
  }
  if (!contact_person?.trim()) {
    return failure(400, "Contact person is required.");
  }
  if (!contact_email?.trim() || !contact_email.includes("@")) {
    return failure(400, "Valid contact email is required.");
  }

  const validity = Number(validity_days) > 0 ? Number(validity_days) : 30;
  const cleanClientId = client_id && client_id !== "none" ? client_id : null;

  const slug = generatePartnerSlug(enterprise_name.trim());
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || process.env.SITE_URL || origin;
  const invitation_url = `${siteUrl.replace(/\/+$/, "")}/invitation/${slug}`;

  const supabase = createAdminClient();

  let clientName: string | null = null;
  if (cleanClientId) {
    const { data: clientData } = await supabase
      .from("client_master")
      .select("client_name")
      .eq("client_id", cleanClientId)
      .maybeSingle<{ client_name: string | null }>();
    if (clientData?.client_name) clientName = clientData.client_name;
  }

  let past: PastAssessment | null;
  try {
    past = await latestAssessment(supabase, contact_email);
  } catch (err) {
    // Never send the normal invite to someone who may already be on Varna.
    console.error("Checking for an earlier assessment failed:", err instanceof Error ? err.message : err);
    return failure(500, "Couldn't check whether this supplier is already on Varna. Please try again.");
  }
  const email_kind: EmailKind = past ? "existing" : "new";

  const emailData = generateInvitationEmail({
    enterprise_name: enterprise_name.trim(),
    contact_person: contact_person.trim(),
    invitation_url,
    client_name: clientName,
    personal_note: personal_note?.trim() || null,
    validity_days: validity,
    returning: past ? { submittedAt: past.submittedAt } : null,
  });

  if (action === "preview") {
    return {
      ok: true,
      kind: "preview",
      body: { email_kind, preview_html: emailData.html, invitation_url, slug, subject: emailData.subject },
    };
  }

  const expiresAt = new Date(Date.now() + validity * 86400000).toISOString();

  const { data: supplier, error: supplierError } = await supabase
    .from("partner_suppliers")
    .insert({
      enterprise_name: enterprise_name.trim(),
      brand_name: brand_name?.trim() || null,
      contact_person: contact_person.trim(),
      contact_email: contact_email.trim().toLowerCase(),
      contact_phone: phone?.trim() || null,
      state: state || null,
      status: "active",
      source,
    })
    .select("id")
    .single<{ id: string }>();
  if (supplierError) {
    console.error("Error creating partner_supplier:", supplierError);
    return failure(500, `Failed to create partner supplier: ${supplierError.message}`);
  }
  const supplierId = supplier.id;

  if (cleanClientId) {
    const { error: linkError } = await supabase.from("partner_client_supplier_links").insert({
      client_id: cleanClientId,
      supplier_id: supplierId,
      assessment_status: "invited",
    });
    if (linkError) console.warn("Warning linking client to supplier:", linkError.message);
  }

  const { data: invitation, error: invitationError } = await supabase
    .from("partner_invitations")
    .insert({
      slug,
      supplier_id: supplierId,
      client_id: cleanClientId,
      enterprise_name: enterprise_name.trim(),
      brand_name: brand_name?.trim() || null,
      contact_person: contact_person.trim(),
      contact_email: contact_email.trim().toLowerCase(),
      phone: phone?.trim() || null,
      state: state || null,
      category: category || null,
      personal_note: personal_note?.trim() || null,
      validity_days: validity,
      status: "pending",
      invitation_url,
      created_by: createdBy,
      sent_at: null,
      expires_at: expiresAt,
      copy_from: past?.invitationId ?? null,
    })
    .select("id")
    .single<{ id: string }>();
  if (invitationError) {
    console.error("Error creating partner_invitation:", invitationError);
    return failure(500, `Failed to create partner invitation: ${invitationError.message}`);
  }
  const invitationId = invitation.id;

  if (action === "send") {
    const queued = await queueEmail(supabase, {
      invitation_id: invitationId,
      client_id: cleanClientId,
      to_email: contact_email.trim().toLowerCase(),
      subject: emailData.subject,
      html_body: emailData.html,
      text_body: emailData.text,
      created_by: createdBy,
    });
    if (!queued.ok) {
      console.error("Failed to queue invitation email:", queued.error);
      return failure(500, `Invitation saved but the email could not be queued: ${queued.error}`, {
        invitation_url,
        slug,
        invitation_id: invitationId,
      });
    }
  }
  const status = action === "send" ? "queued" : "pending";

  await supabase.from("assessment_pipeline").insert({
    supplier_id: supplierId,
    client_id: cleanClientId,
    status: "invited",
    days_in_status: 0,
    total_days: 0,
  });

  await supabase.from("audit_log").insert({
    user_id: createdBy,
    action: "create_invitation",
    entity_type: "partner_invitation",
    entity_id: invitationId,
    after_state: {
      slug,
      supplier_id: supplierId,
      client_id: cleanClientId,
      enterprise_name,
      contact_email,
      status,
      action,
      email_kind,
    },
  });

  return {
    ok: true,
    kind: "created",
    body: {
      slug,
      invitation_url,
      status,
      email_kind,
      supplier_id: supplierId,
      invitation_id: invitationId,
    },
  };
}
