/**
 * POST /api/hotel-emails/[token]/login/send
 * Emails a sign-in code to the address the link was sent to (never one the
 * caller gives). Same limits as supplier login, counted per request.
 */
import type { NextRequest } from "next/server";
import { emailSender } from "@/lib/email-outbox/config";
import { maskEmail } from "@/lib/email-outbox/mask";
import { asLogin, hotelLoginStore } from "@/lib/list-uploads/hotel-login";
import { requestForToken } from "@/lib/list-uploads/hotel-request-service";
import { createRateLimiter } from "@/lib/rate-limiter";
import { codeEmail, DEFAULT_LIMITS, maskAddress, requestCode } from "@/lib/supplier-login/login";

const perIp = createRateLimiter({ maxRequests: 10, windowMs: 60_000 });

export async function POST(req: NextRequest, { params }: RouteContext<"/api/hotel-emails/[token]/login/send">) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  if (!perIp.check(ip).allowed) return Response.json({ error: "Too many requests. Please wait a minute." }, { status: 429 });

  const { token } = await params;
  const request = await requestForToken(token);
  if (!request) return Response.json({ error: "This link has expired or isn't valid. Ask Varna for a new one." }, { status: 404 });

  try {
    const result = await requestCode(hotelLoginStore(), asLogin(request), new Date());
    if (!result.ok) {
      if (result.reason === "expired") return Response.json({ error: "This link has expired. Ask Varna for a new one." }, { status: 410 });
      const message =
        result.reason === "wait"
          ? "A code was just sent. Please wait a minute before asking for another."
          : "Too many codes were asked for. Please try again later.";
      return Response.json({ error: message, retryAt: result.retryAt.toISOString() }, { status: 429 });
    }
    const sender = emailSender();
    try {
      const sent = await sender.send({ to: request.sentTo, ...codeEmail(result.code, DEFAULT_LIMITS.codeMinutes, "the missing supplier emails page") });
      if (!sent.ok) {
        console.error(`[hotel-login] Code email to ${maskEmail(request.sentTo)} failed: ${sent.kind}`);
        return Response.json({ error: "We couldn't send the code. Please try again shortly." }, { status: 502 });
      }
    } finally {
      sender.close();
    }
    return Response.json({ sent: true, to: maskAddress(request.sentTo) });
  } catch (err) {
    console.error("[hotel-login] Sending a code failed:", err instanceof Error ? err.message : "unknown error");
    return Response.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}
