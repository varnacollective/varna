/**
 * POST /api/invitation/[slug]/login/verify  { code }
 * Checks the code and sets the session cookie for this invitation.
 */
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod/v4";
import { checkCode } from "@/lib/supplier-login/login";
import { invitationForSlug, loginStore, setSessionCookie } from "@/lib/supplier-login/server";
import { createRateLimiter } from "@/lib/rate-limiter";

const perIp = createRateLimiter({ maxRequests: 20, windowMs: 60_000 });
const Body = z.strictObject({ code: z.string().max(20) });

const MESSAGES = {
  expired: "This invitation has expired.",
  no_code: "Please ask for a new code.",
  wrong: "That code isn't right. Please check it and try again.",
  code_expired: "That code has expired. Please ask for a new one.",
  too_many_tries: "Too many wrong tries. Please ask for a new code.",
} as const;

export async function POST(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  if (!perIp.check(ip).allowed) {
    return NextResponse.json({ error: "Too many requests. Please wait a minute." }, { status: 429 });
  }

  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Please enter the 6-digit code." }, { status: 400 });

  const { slug } = await params;
  const invitation = await invitationForSlug(slug);
  if (!invitation) return NextResponse.json({ error: "Invitation not found" }, { status: 404 });

  try {
    const result = await checkCode(loginStore(), invitation, body.data.code, new Date());
    if (!result.ok) return NextResponse.json({ error: MESSAGES[result.reason] }, { status: 400 });
    await setSessionCookie(invitation.id, result.token, result.expiresAt);
    return NextResponse.json({ signedIn: true });
  } catch (err) {
    console.error("[supplier-login] Checking a code failed:", err instanceof Error ? err.message : "unknown error");
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}
