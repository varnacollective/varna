import { NextResponse } from "next/server";
import { requireSupplier } from "@/lib/supplier-login/server";
import { StartBody, startUpload } from "@/lib/supplier-uploads/server";

/** Checks a file and returns a one-time link the browser uploads it to. */
export async function POST(req: Request, { params }: RouteContext<"/api/invitation/[slug]/upload/start">) {
  const { slug } = await params;
  const access = await requireSupplier(slug);
  if (!access.ok) return access.response;

  const body = StartBody.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Please choose the file again." }, { status: 400 });

  const result = await startUpload(access.invitation.id, body.data);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json(result.value);
}
