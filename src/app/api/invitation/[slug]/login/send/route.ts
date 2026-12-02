/**
 * POST /api/invitation/[slug]/login/send
 * Emails a sign-in code to the invited address (never to an address the
 * caller gives). Limits are counted per invitation in the database.
 */
import { NextResponse, type NextRequest } from "next/server";
import { emailSender } from "@/lib/email-outbox/config";
import { maskEmail } from "@/lib/email-outbox/mask";
import { codeEmail, DEFAULT_LIMITS, maskAddress, requestCode } from "@/lib/supplier-login/login";
import { invitationForSlug, loginStore } from "@/lib/supplier-login/server";
import { createRateLimiter } from "@/lib/rate-limiter";

const perIp = createRateLimiter({ maxRequests: 10, windowMs: 60_000 });

function clientIp(req: NextRequest): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  if (!perIp.check(clientIp(req)).allowed) {
    return NextResponse.json({ error: "Too many requests. Please wait a minute." }, { status: 429 });
  }

  const { slug } = await params;
  const invitation = await invitationForSlug(slug);
  if (!invitation) return NextResponse.json({ error: "Invitation not found" }, { status: 404 });
  if (invitation.status === "declined") {
    return NextResponse.json({ error: "This invitation was declined." }, { status: 403 });
  }

  try {
    const result = await requestCode(loginStore(), invitation, new Date());
    if (!result.ok) {
      if (result.reason === "expired") {
        return NextResponse.json({ error: "This invitation has expired." }, { status: 410 });
      }
      const message =
        result.reason === "wait"
          ? "A code was just sent. Please wait a minute before asking for another."
          : "Too many codes were asked for. Please try again later.";
      return NextResponse.json({ error: message, retryAt: result.retryAt.toISOString() }, { status: 429 });
    }

    const email = codeEmail(result.code, DEFAULT_LIMITS.codeMinutes);
    const sent = await emailSender().send({ to: invitation.contactEmail, ...email });
    if (!sent.ok) {
      console.error(`[supplier-login] Code email to ${maskEmail(invitation.contactEmail)} failed: ${sent.kind}`);
      return NextResponse.json({ error: "We couldn't send the code. Please try again shortly." }, { status: 502 });
    }
    return NextResponse.json({ sent: true, to: maskAddress(invitation.contactEmail) });
  } catch (err) {
    console.error("[supplier-login] Sending a code failed:", err instanceof Error ? err.message : "unknown error");
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}
