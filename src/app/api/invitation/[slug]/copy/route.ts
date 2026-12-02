import { NextResponse } from "next/server";
import { CopyBody, chooseCopy } from "@/lib/existing-suppliers/copy";
import { requireSupplier } from "@/lib/supplier-login/server";
import { createAdminClient } from "@/utils/supabase/admin";

/** A supplier already on Varna copies their latest assessment into this one, or starts fresh. */
export async function POST(req: Request, { params }: RouteContext<"/api/invitation/[slug]/copy">) {
  const { slug } = await params;
  const access = await requireSupplier(slug);
  if (!access.ok) return access.response;

  const body = CopyBody.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Please choose again." }, { status: 400 });

  const outcome = await chooseCopy(createAdminClient(), access.invitation.id, body.data.choice);
  if (!outcome.ok) return NextResponse.json({ error: outcome.error }, { status: outcome.status });
  return NextResponse.json(outcome);
}
