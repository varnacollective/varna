import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/utils/supabase/admin";
import { requireSupplier } from "@/lib/supplier-login/server";

// Uploads go straight to storage: see ./start and ./finish.

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await params;
    const { searchParams } = new URL(req.url);
    const documentId = searchParams.get("documentId");

    if (!slug || !documentId) {
      return NextResponse.json({ error: "Missing slug or documentId" }, { status: 400 });
    }
    // Only a supplier signed in with the emailed code may use this.
    const access = await requireSupplier(slug);
    if (!access.ok) return access.response;

    const admin = createAdminClient();

    // Verify invitation
    const { data: invitation } = await admin
      .from("partner_invitations")
      .select("id")
      .eq("slug", slug)
      .single();

    if (!invitation) {
      return NextResponse.json({ error: "Invitation not found" }, { status: 404 });
    }

    // Get document
    const { data: doc } = await admin
      .from("partner_documents")
      .select("id, file_path, storage_bucket")
      .eq("id", documentId)
      .eq("invitation_id", invitation.id)
      .single();

    if (doc) {
      await admin.storage.from(doc.storage_bucket || "partner-documents").remove([doc.file_path]);
      await admin.from("partner_documents").delete().eq("id", doc.id);
    }

    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error("[API Invitation Delete Doc] Error:", err);
    return NextResponse.json(
      { error: err?.message || "Failed to delete document" },
      { status: 500 }
    );
  }
}
