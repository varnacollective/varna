import { missingEmailsFileName, missingEmailsWorkbook } from "@/lib/list-uploads/missing-emails-file";
import { missingEmailSuppliers } from "@/lib/list-uploads/missing-emails";
import { receiveReturnedFile, requestForToken } from "@/lib/list-uploads/hotel-request-service";

/**
 * The hotel's link (no sign-in; the token is the key, valid 30 days):
 *   GET   the missing-emails Excel, as it is now
 *   POST  (form data, "file") the same Excel back, with emails filled in
 */

const MAX_RETURNED_BYTES = 4 * 1024 * 1024;
const expired = () => Response.json({ error: "This link has expired or isn't valid. Ask Varna for a new one." }, { status: 404 });

export async function GET(_request: Request, { params }: RouteContext<"/api/hotel-emails/[token]">) {
  const { token } = await params;
  const open = await requestForToken(token);
  if (!open) return expired();
  const found = await missingEmailSuppliers(open.hotel.id);
  if (!found) return expired();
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
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return Response.json({ error: "Choose the filled-in Excel." }, { status: 400 });
  if (file.size > MAX_RETURNED_BYTES) return Response.json({ error: "The file is over 4 MB: that isn't the missing-emails Excel." }, { status: 400 });

  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || process.env.SITE_URL || new URL(request.url).origin;
  const result = await receiveReturnedFile(token, new Uint8Array(await file.arrayBuffer()), siteUrl);
  if (!result.ok) return Response.json({ error: result.error }, { status: result.status });
  const { updated, skipped } = result.applied;
  // The hotel sees counts and its own row problems, nothing else.
  return Response.json({ updated: updated.length, skipped: skipped.map((s) => ({ row: s.row, reason: s.reason })) });
}
