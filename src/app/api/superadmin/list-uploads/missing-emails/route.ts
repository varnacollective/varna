import { badRequest, superadminId, unauthorized } from "@/lib/list-uploads/auth";
import { applyReturnedEmails, missingEmailSuppliers } from "@/lib/list-uploads/missing-emails";
import { missingEmailsFileName, missingEmailsWorkbook } from "@/lib/list-uploads/missing-emails-file";

/**
 * GET ?hotel=CLT-001 (or none): the missing-emails Excel for a hotel.
 * POST (form data, "file"): the same Excel back, with emails filled in.
 */

/** A returned file is small: one row per supplier. */
const MAX_RETURNED_BYTES = 4 * 1024 * 1024;

export async function GET(request: Request) {
  if (!(await superadminId())) return unauthorized();
  const hotelId = new URL(request.url).searchParams.get("hotel")?.trim();
  if (!hotelId) return badRequest("Choose a hotel.");

  const found = await missingEmailSuppliers(hotelId);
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

export async function POST(request: Request) {
  const userId = await superadminId();
  if (!userId) return unauthorized();
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return badRequest("Attach the returned Excel.");
  if (file.size > MAX_RETURNED_BYTES) return badRequest("The file is over 4 MB: that isn't a missing-emails Excel.");

  const result = await applyReturnedEmails(new Uint8Array(await file.arrayBuffer()), userId);
  if (!result.ok) return badRequest(result.error);
  return Response.json(result.applied);
}
