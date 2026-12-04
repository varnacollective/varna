import { NextResponse } from "next/server";
import { requireSupplier } from "@/lib/supplier-login/server";
import { CancelBody, cancelUpload } from "@/lib/supplier-uploads/server";

/** Ends an upload the browser couldn't finish, so it doesn't count as open. */
export async function POST(req: Request, { params }: RouteContext<"/api/invitation/[slug]/upload/cancel">) {
  const { slug } = await params;
  const access = await requireSupplier(slug);
  if (!access.ok) return access.response;

  const body = CancelBody.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Missing upload." }, { status: 400 });

  const result = await cancelUpload(access.invitation.id, body.data.path);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json({ ok: true });
}
