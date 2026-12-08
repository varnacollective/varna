import { badRequest, superadminId, unauthorized } from "@/lib/list-uploads/auth";
import { setHotelContactEmail } from "@/lib/list-uploads/hotel-request-service";

/** PATCH { hotel: "CLT-001", email: "a@b.com" | null }: the hotel's contact email. */
export async function PATCH(request: Request) {
  if (!(await superadminId())) return unauthorized();
  const body = (await request.json().catch(() => null)) as { hotel?: unknown; email?: unknown } | null;
  const hotelId = typeof body?.hotel === "string" ? body.hotel.trim() : "";
  if (!hotelId) return badRequest("Choose a hotel.");
  if (body?.email !== null && typeof body?.email !== "string") return badRequest("Enter an email.");
  if (typeof body.email === "string" && body.email.length > 254) return badRequest("That email is too long.");

  const result = await setHotelContactEmail(hotelId, body.email);
  if (!result.ok) return badRequest(result.error);
  return Response.json({ ok: true });
}
