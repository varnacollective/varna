/**
 * The supplier help chat.
 *   GET   this supplier's questions and answers
 *   POST  { question, section? }: answered, explained, or offered to the team
 *   PATCH { id, choice }: the supplier's yes ("send") or no ("decline") to an offer
 * Only for a supplier signed in with the emailed code; who is asking comes
 * from that session, never from the request.
 */
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod/v4";
import { askQuestion, HANDOFF_MESSAGE, settleOffer, type SavedQuestion } from "@/agents/support/help";
import { createRateLimiter } from "@/lib/rate-limiter";
import { helpDeps, helpStore } from "@/lib/supplier-help/config";
import { requireSupplier } from "@/lib/supplier-login/server";

const perIp = createRateLimiter({ maxRequests: 15, windowMs: 60_000 });
const Body = z.strictObject({
  question: z.string().max(10_000),
  /** The questions and hints of the form section on screen; capped so it can't run up the AI bill. */
  section: z
    .string()
    .max(20_000)
    .transform((text) => text.slice(0, 4000))
    .optional(),
});
const Settle = z.strictObject({ id: z.uuid(), choice: z.enum(["send", "decline"]) });

/** What the supplier sees: an open question shows the "passed to the team" note. */
function view(q: SavedQuestion) {
  return {
    id: q.id,
    question: q.question,
    answer: q.answer ?? HANDOFF_MESSAGE,
    waiting: q.status === "open",
    kind: q.replyKind,
    createdAt: q.createdAt.toISOString(),
    repliedAt: q.repliedAt?.toISOString() ?? null,
  };
}

export async function GET(_req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const access = await requireSupplier(slug);
  if (!access.ok) return access.response;
  try {
    const history = await helpStore().history(access.invitation.id);
    return NextResponse.json({ messages: history.map(view) });
  } catch (err) {
    console.error("[supplier-help] Reading the chat failed:", err instanceof Error ? err.message : "unknown error");
    return NextResponse.json({ error: "We couldn't load your questions. Please try again." }, { status: 500 });
  }
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  if (!perIp.check(ip).allowed) {
    return NextResponse.json({ error: "Too many questions at once. Please wait a minute." }, { status: 429 });
  }
  const { slug } = await params;
  const access = await requireSupplier(slug);
  if (!access.ok) return access.response;

  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Please type your question." }, { status: 400 });

  const { invitation } = access;
  try {
    const outcome = await askQuestion(
      helpDeps(),
      { invitationId: invitation.id, clientId: invitation.clientId, enterpriseName: invitation.enterpriseName },
      body.data.question,
      new Date(),
      body.data.section ?? "",
    );
    if (outcome.kind === "refused") return NextResponse.json({ error: outcome.message }, { status: 429 });
    // A typed yes or no also changes the earlier offer it answered.
    return NextResponse.json({ message: view(outcome.question), updated: outcome.settled ? view(outcome.settled) : null });
  } catch (err) {
    console.error("[supplier-help] Answering failed:", err instanceof Error ? err.message : "unknown error");
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const access = await requireSupplier(slug);
  if (!access.ok) return access.response;
  const body = Settle.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 400 });

  const { invitation } = access;
  try {
    const question = await settleOffer(
      helpDeps(),
      { invitationId: invitation.id, clientId: invitation.clientId, enterpriseName: invitation.enterpriseName },
      body.data.id,
      body.data.choice,
    );
    if (!question) return NextResponse.json({ error: "This question was already answered." }, { status: 409 });
    return NextResponse.json({ message: view(question) });
  } catch (err) {
    console.error("[supplier-help] Settling an offer failed:", err instanceof Error ? err.message : "unknown error");
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}
