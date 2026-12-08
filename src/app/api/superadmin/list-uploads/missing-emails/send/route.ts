import { badRequest, superadminId, unauthorized } from "@/lib/list-uploads/auth";
import { sendMissingEmailsRequest } from "@/lib/list-uploads/hotel-request-service";

/** POST { hotel: "CLT-001" }: emails the hotel's contact a link to fill in the missing emails. */
export async function POST(request: Request) {
  const userId = await superadminId();
  if (!userId) return unauthorized();
  const body = (await request.json().catch(() => null)) as { hotel?: unknown } | null;
  const hotelId = typeof body?.hotel === "string" ? body.hotel.trim() : "";
  if (!hotelId) return badRequest("Choose a hotel.");

  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || process.env.SITE_URL || new URL(request.url).origin;
  const result = await sendMissingEmailsRequest(hotelId, userId, siteUrl);
  if (!result.ok) return Response.json({ error: result.error }, { status: result.status });
  return Response.json({ sentTo: result.sentTo, missing: result.missing });
}
