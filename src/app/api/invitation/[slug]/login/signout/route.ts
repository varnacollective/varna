/** POST /api/invitation/[slug]/login/signout: ends this browser's session. */
import { NextResponse } from "next/server";
import { invitationForSlug, signOut } from "@/lib/supplier-login/server";

export async function POST(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const invitation = await invitationForSlug(slug);
  if (!invitation) return NextResponse.json({ error: "Invitation not found" }, { status: 404 });
  try {
    await signOut(invitation);
    return NextResponse.json({ signedOut: true });
  } catch (err) {
    console.error("[supplier-login] Signing out failed:", err instanceof Error ? err.message : "unknown error");
    return NextResponse.json({ error: "We couldn't sign you out. Please try again." }, { status: 500 });
  }
}
