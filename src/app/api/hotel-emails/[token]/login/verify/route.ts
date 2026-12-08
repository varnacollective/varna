/**
 * POST /api/hotel-emails/[token]/login/verify  { code }
 * Checks the code and sets the session cookie for this link.
 */
import type { NextRequest } from "next/server";
import { z } from "zod/v4";
import { asLogin, hotelLoginStore, setHotelSessionCookie } from "@/lib/list-uploads/hotel-login";
import { requestForToken } from "@/lib/list-uploads/hotel-request-service";
import { createRateLimiter } from "@/lib/rate-limiter";
import { checkCode } from "@/lib/supplier-login/login";

const perIp = createRateLimiter({ maxRequests: 20, windowMs: 60_000 });
const Body = z.strictObject({ code: z.string().max(20) });

const MESSAGES = {
  expired: "This link has expired. Ask Varna for a new one.",
  no_code: "Please ask for a new code.",
  wrong: "That code isn't right. Please check it and try again.",
  code_expired: "That code has expired. Please ask for a new one.",
  too_many_tries: "Too many wrong tries. Please ask for a new code.",
} as const;

export async function POST(req: NextRequest, { params }: RouteContext<"/api/hotel-emails/[token]/login/verify">) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  if (!perIp.check(ip).allowed) return Response.json({ error: "Too many requests. Please wait a minute." }, { status: 429 });

  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return Response.json({ error: "Please enter the 6-digit code." }, { status: 400 });

  const { token } = await params;
  const request = await requestForToken(token);
  if (!request) return Response.json({ error: "This link has expired or isn't valid. Ask Varna for a new one." }, { status: 404 });

  try {
    const result = await checkCode(hotelLoginStore(), asLogin(request), body.data.code, new Date());
    if (!result.ok) return Response.json({ error: MESSAGES[result.reason] }, { status: 400 });
    await setHotelSessionCookie(request.id, result.token, result.expiresAt);
    return Response.json({ signedIn: true });
  } catch (err) {
    console.error("[hotel-login] Checking a code failed:", err instanceof Error ? err.message : "unknown error");
    return Response.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}
