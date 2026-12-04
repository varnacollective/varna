import { NextResponse } from "next/server";
import { requireSupplier } from "@/lib/supplier-login/server";
import { fileLink } from "@/lib/supplier-uploads/server";

/** Opens one of the supplier's own files: a redirect to a 5-minute link. */
export async function GET(_req: Request, { params }: RouteContext<"/api/invitation/[slug]/files/[documentId]">) {
  const { slug, documentId } = await params;
  const access = await requireSupplier(slug);
  if (!access.ok) return access.response;

  const link = await fileLink(access.invitation.id, documentId);
  if (!link.ok) return NextResponse.json({ error: link.error }, { status: link.status });
  return NextResponse.redirect(link.value, { status: 303, headers: { "Cache-Control": "no-store" } });
}
