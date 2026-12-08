import { missingEmailsFileName, missingEmailsWorkbook } from "@/lib/list-uploads/missing-emails-file";
import { missingEmailSuppliers } from "@/lib/list-uploads/missing-emails";
import { requireHotel } from "@/lib/list-uploads/hotel-login";
import { receiveReturnedFile } from "@/lib/list-uploads/hotel-request-service";

/**
 * The hotel's link (valid 30 days), once signed in with the emailed code:
 *   GET   the missing-emails Excel, as it is now
 *   POST  (form data, "file") the same Excel back, with emails filled in
 */

const MAX_RETURNED_BYTES = 4 * 1024 * 1024;

export async function GET(_request: Request, { params }: RouteContext<"/api/hotel-emails/[token]">) {
  const { token } = await params;
  const hotel = await requireHotel(token);
  if (!hotel.ok) return hotel.response;
  const found = await missingEmailSuppliers(hotel.request.hotel.id);
  if (!found) return Response.json({ error: "Hotel not found." }, { status: 404 });
  const bytes = missingEmailsWorkbook(found.hotel, found.suppliers);
  const name = missingEmailsFileName(found.hotel.name, new Date());
  return new Response(bytes.slice().buffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="missing-emails.xlsx"; filename*=UTF-8''${encodeURIComponent(name)}`,
      "Cache-Control": "no-store",
    },
  });
}

export async function POST(request: Request, { params }: RouteContext<"/api/hotel-emails/[token]">) {
  const { token } = await params;
  const hotel = await requireHotel(token);
  if (!hotel.ok) return hotel.response;
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return Response.json({ error: "Choose the filled-in Excel." }, { status: 400 });
  if (file.size > MAX_RETURNED_BYTES) return Response.json({ error: "The file is over 4 MB: that isn't the missing-emails Excel." }, { status: 400 });

  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || process.env.SITE_URL || new URL(request.url).origin;
  const result = await receiveReturnedFile(hotel.request, new Uint8Array(await file.arrayBuffer()), siteUrl);
  if (!result.ok) return Response.json({ error: result.error }, { status: result.status });
  const { updated, skipped } = result.applied;
  // The hotel sees counts and its own row problems, nothing else.
  return Response.json({ updated: updated.length, skipped: skipped.map((s) => ({ row: s.row, reason: s.reason })) });
}
