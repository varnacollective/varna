import { NextResponse } from "next/server";
import { requireSupplier } from "@/lib/supplier-login/server";
import { FinishBody, finishUpload } from "@/lib/supplier-uploads/server";

/** Records a file the browser has uploaded, after checking the stored copy. */
export async function POST(req: Request, { params }: RouteContext<"/api/invitation/[slug]/upload/finish">) {
  const { slug } = await params;
  const access = await requireSupplier(slug);
  if (!access.ok) return access.response;

  const body = FinishBody.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Please upload the file again." }, { status: 400 });

  const result = await finishUpload(access.invitation.id, body.data);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json({ document: result.value });
}
