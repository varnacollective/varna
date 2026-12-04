import { NextResponse } from "next/server";
import { requireSupplier } from "@/lib/supplier-login/server";
import { readSupplierDocuments } from "@/lib/document-reads/server";

// Several files, each a model call with retries.
export const maxDuration = 300;

/** Reads the supplier's GST, Udyam and certificate files; returns the answers they give, for the form to fill in. */
export async function POST(_req: Request, { params }: RouteContext<"/api/invitation/[slug]/read-documents">) {
  const { slug } = await params;
  const access = await requireSupplier(slug);
  if (!access.ok) return access.response;

  const result = await readSupplierDocuments({ id: access.invitation.id, clientId: access.invitation.clientId, status: access.invitation.status });
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json({ proposals: result.value.proposals, failed: result.value.notes });
}
