import "server-only";
import { emailSender } from "@/lib/email-outbox/config";
import { maskEmail } from "@/lib/email-outbox/mask";
import { createAdminClient } from "@/utils/supabase/admin";
import { UPLOAD_BUCKET } from "./files";
import { hotelHref, NO_HOTEL } from "./hotels";
import { hashRequestToken, hotelRequestEmail, isRequestToken, newRequestToken, REQUEST_DAYS, requestUrl, teamReturnedEmail } from "./hotel-requests";
import { applyReturnedEmails, missingEmailSuppliers, type AppliedEmails } from "./missing-emails";
import { isSendableEmail } from "./review-row";

/**
 * Asking a hotel for its suppliers' missing emails. A superadmin presses
 * "Send list to hotel": the hotel's contact gets a link, signs in with an
 * emailed code (hotel-login.ts), downloads the Excel, fills it in and uploads it. The emails go through the same
 * checks as on the review page, and the team gets an email to check them.
 */

export interface HotelContact {
  id: string;
  name: string;
  contactName: string | null;
  contactEmail: string | null;
}

export interface LatestRequest {
  sentTo: string;
  sentAt: string;
  expiresAt: string;
  returnedAt: string | null;
  updated: number | null;
  skipped: number | null;
}

export async function hotelContact(hotelId: string): Promise<HotelContact | null> {
  if (hotelId === NO_HOTEL) return null;
  const { data, error } = await createAdminClient()
    .from("client_master")
    .select("client_id, client_name, procurement_contact_name, contact_email")
    .eq("client_id", hotelId)
    .maybeSingle<{ client_id: string; client_name: string | null; procurement_contact_name: string | null; contact_email: string | null }>();
  if (error) throw new Error(error.message);
  if (!data) return null;
  return {
    id: data.client_id,
    name: data.client_name ?? data.client_id,
    contactName: data.procurement_contact_name,
    contactEmail: data.contact_email?.trim() || null,
  };
}

/** Changes the hotel's contact email (null clears it). */
export async function setHotelContactEmail(hotelId: string, email: string | null): Promise<{ ok: true } | { ok: false; error: string }> {
  const value = email?.trim() || null;
  if (value !== null && !isSendableEmail(value)) return { ok: false, error: "That email doesn't look valid." };
  if (!(await hotelContact(hotelId))) return { ok: false, error: "Hotel not found." };
  const { error } = await createAdminClient().from("client_master").update({ contact_email: value }).eq("client_id", hotelId);
  return error ? { ok: false, error: error.message } : { ok: true };
}

export async function latestRequest(hotelId: string): Promise<LatestRequest | null> {
  const { data, error } = await createAdminClient()
    .from("hotel_email_requests")
    .select("sent_to, created_at, expires_at, returned_at, returned_updated, returned_skipped")
    .eq("client_id", hotelId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle<{
      sent_to: string;
      created_at: string;
      expires_at: string;
      returned_at: string | null;
      returned_updated: number | null;
      returned_skipped: number | null;
    }>();
  // Before the migration runs, the page still works: no request shown.
  if (error || !data) return null;
  return {
    sentTo: data.sent_to,
    sentAt: data.created_at,
    expiresAt: data.expires_at,
    returnedAt: data.returned_at,
    updated: data.returned_updated,
    skipped: data.returned_skipped,
  };
}

export type SendOutcome = { ok: true; sentTo: string; missing: number } | { ok: false; status: number; error: string };

/** Emails the hotel's contact a link to fill in the missing emails. */
export async function sendMissingEmailsRequest(hotelId: string, userId: string, siteUrl: string): Promise<SendOutcome> {
  const hotel = await hotelContact(hotelId);
  if (!hotel) return { ok: false, status: 404, error: "Hotel not found." };
  if (!hotel.contactEmail || !isSendableEmail(hotel.contactEmail)) {
    return { ok: false, status: 400, error: "Add the hotel's contact email first." };
  }
  const found = await missingEmailSuppliers(hotelId);
  const missing = found?.suppliers.length ?? 0;
  if (missing === 0) return { ok: false, status: 400, error: "Every supplier of this hotel has an email." };

  const db = createAdminClient();
  const { token, hash } = newRequestToken();
  const expiresAt = new Date(Date.now() + REQUEST_DAYS * 24 * 60 * 60 * 1000);
  const { data: row, error } = await db
    .from("hotel_email_requests")
    .insert({
      client_id: hotel.id,
      token_hash: hash,
      sent_to: hotel.contactEmail,
      missing_count: missing,
      created_by: userId,
      expires_at: expiresAt.toISOString(),
    })
    .select("id")
    .single<{ id: string }>();
  if (error) return { ok: false, status: 500, error: error.message };

  const email = hotelRequestEmail({
    hotelName: hotel.name,
    contactName: hotel.contactName,
    missing,
    url: requestUrl(siteUrl, token),
    expiresAt,
  });
  const sender = emailSender();
  try {
    const sent = await sender.send({ to: hotel.contactEmail, ...email });
    if (!sent.ok) {
      // Not sent: the link was never given out, so it goes.
      await db.from("hotel_email_requests").delete().eq("id", row.id);
      console.error(`[hotel-emails] Email to ${maskEmail(hotel.contactEmail)} failed: ${sent.kind}`);
      return { ok: false, status: 502, error: "The email could not be sent. Try again in a minute." };
    }
  } finally {
    sender.close();
  }
  return { ok: true, sentTo: hotel.contactEmail, missing };
}

interface RequestRow {
  id: string;
  client_id: string;
  sent_to: string;
  expires_at: string;
}

export interface OpenRequest {
  id: string;
  hotel: HotelContact;
  /** The address the link went to: sign-in codes go here only. */
  sentTo: string;
  expiresAt: string;
  missing: number;
}

/** The request behind a link, if the link is real and still works. */
export async function requestForToken(token: string): Promise<OpenRequest | null> {
  if (!isRequestToken(token)) return null;
  const { data, error } = await createAdminClient()
    .from("hotel_email_requests")
    .select("id, client_id, sent_to, expires_at")
    .eq("token_hash", hashRequestToken(token))
    .maybeSingle<RequestRow>();
  if (error || !data || new Date(data.expires_at).getTime() < Date.now()) return null;
  const [hotel, found] = await Promise.all([hotelContact(data.client_id), missingEmailSuppliers(data.client_id)]);
  if (!hotel) return null;
  return { id: data.id, hotel, sentTo: data.sent_to, expiresAt: data.expires_at, missing: found?.suppliers.length ?? 0 };
}

export type ReturnOutcome = { ok: true; applied: AppliedEmails } | { ok: false; status: number; error: string };

/** The signed-in hotel's filled-in Excel: kept as evidence, applied, and the team told. */
export async function receiveReturnedFile(request: OpenRequest, bytes: Uint8Array, siteUrl: string): Promise<ReturnOutcome> {
  const result = await applyReturnedEmails(bytes, `hotel:${request.hotel.id}`, request.hotel.id);
  if (!result.ok) return { ok: false, status: 400, error: result.error };

  const db = createAdminClient();
  const path = `hotel-email-requests/${request.id}/${new Date().toISOString().replace(/[:.]/g, "-")}.xlsx`;
  const stored = await db.storage
    .from(UPLOAD_BUCKET)
    .upload(path, bytes, { contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  if (stored.error) console.warn("[hotel-emails] Could not keep the returned file:", stored.error.message);
  const { updated, skipped } = result.applied;
  await db
    .from("hotel_email_requests")
    .update({
      returned_at: new Date().toISOString(),
      returned_file_path: stored.error ? null : path,
      returned_updated: updated.length,
      returned_skipped: skipped.length,
    })
    .eq("id", request.id);

  await notifyTeam(request.hotel, updated.length, skipped.length, siteUrl);
  return { ok: true, applied: result.applied };
}

/** The help chat's team addresses (set on the Help page), else the help email. */
async function teamAddresses(): Promise<string[]> {
  const { data } = await createAdminClient()
    .from("supplier_help_settings")
    .select("notify_emails")
    .eq("id", 1)
    .maybeSingle<{ notify_emails: string[] | null }>();
  const listed = (data?.notify_emails ?? []).filter((e) => isSendableEmail(e));
  if (listed.length > 0) return listed;
  const help = process.env.VARNA_HELP_EMAIL?.trim();
  return help && isSendableEmail(help) ? [help] : [];
}

async function notifyTeam(hotel: HotelContact, updated: number, skipped: number, siteUrl: string): Promise<void> {
  const to = await teamAddresses();
  if (to.length === 0) return;
  const email = teamReturnedEmail({ hotelName: hotel.name, updated, skipped, url: `${siteUrl.replace(/\/+$/, "")}${hotelHref(hotel.id)}` });
  const sender = emailSender();
  try {
    for (const address of to) {
      const sent = await sender.send({ to: address, ...email });
      if (!sent.ok) console.error(`[hotel-emails] Team email to ${maskEmail(address)} failed: ${sent.kind}`);
    }
  } finally {
    sender.close();
  }
}
