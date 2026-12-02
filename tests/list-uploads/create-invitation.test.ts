import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A fake database that records every write and answers reads from `answers`.
 * Enough of the Supabase query builder for createInvitation.
 */
interface Write {
  table: string;
  op: "insert" | "update";
  values: Record<string, unknown>;
}
const writes: Write[] = [];
const answers: Record<string, { data: unknown; error: { message: string } | null }> = {};

function query(table: string) {
  const result = () => Promise.resolve(answers[table] ?? { data: null, error: null });
  const builder = {
    select: () => builder,
    eq: () => builder,
    maybeSingle: result,
    single: result,
    insert: (values: Record<string, unknown>) => {
      writes.push({ table, op: "insert", values });
      return Object.assign(result(), builder);
    },
    update: (values: Record<string, unknown>) => {
      writes.push({ table, op: "update", values });
      return builder;
    },
  };
  return builder;
}

vi.mock("@/utils/supabase/admin", () => ({ createAdminClient: () => ({ from: query }) }));

const queueEmail = vi.fn();
vi.mock("@/lib/email-outbox/queue", () => ({ queueEmail }));

const latestAssessment = vi.fn();
vi.mock("@/lib/existing-suppliers/lookup", () => ({ latestAssessment }));

const { createInvitation } = await import("@/lib/invitations/create-invitation");

// Synthetic data only.
const input = {
  enterprise_name: "  Example Handloom  ",
  contact_person: "Asha Rao",
  contact_email: " Asha@Example.com ",
  client_id: "CLT-001",
};
const context = { action: "send" as const, createdBy: "admin-1", origin: "https://app.example.com" };

beforeEach(() => {
  writes.length = 0;
  for (const key of Object.keys(answers)) Reflect.deleteProperty(answers, key);
  answers.client_master = { data: { client_name: "Example Hotel" }, error: null };
  answers.partner_suppliers = { data: { id: "supplier-1" }, error: null };
  answers.partner_invitations = { data: { id: "invitation-1" }, error: null };
  queueEmail.mockReset().mockResolvedValue({ ok: true, id: "email-1" });
  latestAssessment.mockReset().mockResolvedValue(null);
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
  vi.stubEnv("SITE_URL", "");
});

describe("createInvitation: checks", () => {
  it.each([
    [{ ...input, enterprise_name: " " }, "Enterprise legal name is required."],
    [{ ...input, contact_person: null }, "Contact person is required."],
    [{ ...input, contact_email: "no-at-sign" }, "Valid contact email is required."],
    [{ ...input, contact_email: null }, "Valid contact email is required."],
  ])("refuses missing details before touching the database (%#)", async (bad, error) => {
    const outcome = await createInvitation(bad, context);
    expect(outcome).toEqual({ ok: false, status: 400, body: { error } });
    expect(writes).toEqual([]);
    expect(queueEmail).not.toHaveBeenCalled();
  });
});

describe("createInvitation: preview", () => {
  it("renders the email with the hotel's name and saves nothing", async () => {
    const outcome = await createInvitation(input, { ...context, action: "preview" });
    expect(outcome.ok && outcome.kind).toBe("preview");
    if (!outcome.ok || outcome.kind !== "preview") return;
    expect(outcome.body.slug).toMatch(/^example-handloom-[a-z0-9]{16}$/);
    expect(outcome.body.invitation_url).toBe(`https://app.example.com/invitation/${outcome.body.slug}`);
    expect(outcome.body.preview_html).toContain("Example Hotel");
    expect(writes).toEqual([]);
  });
});

describe("createInvitation: send", () => {
  it("creates the supplier, link, invitation, pipeline entry and audit record, and queues the email", async () => {
    const outcome = await createInvitation(input, context);

    expect(outcome).toMatchObject({
      ok: true,
      kind: "created",
      body: { status: "queued", supplier_id: "supplier-1", invitation_id: "invitation-1" },
    });
    expect(writes.map((w) => `${w.op} ${w.table}`)).toEqual([
      "insert partner_suppliers",
      "insert partner_client_supplier_links",
      "insert partner_invitations",
      "insert assessment_pipeline",
      "insert audit_log",
    ]);
    expect(writes[0]?.values).toMatchObject({
      enterprise_name: "Example Handloom",
      contact_email: "asha@example.com",
      source: "manual",
    });
    // Only the outbox marks it "sent", once the mail server has accepted it.
    expect(writes[2]?.values).toMatchObject({ status: "pending", sent_at: null, validity_days: 30, created_by: "admin-1" });
    expect(queueEmail).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        invitation_id: "invitation-1",
        client_id: "CLT-001",
        to_email: "asha@example.com",
        created_by: "admin-1",
        html_body: expect.stringContaining("Example Hotel") as unknown,
        text_body: expect.stringContaining("Asha Rao") as unknown,
      }),
    );
  });

  it("saves without emailing, and skips the hotel link when there is no hotel", async () => {
    const outcome = await createInvitation({ ...input, client_id: "none" }, { ...context, action: "save" });
    expect(outcome).toMatchObject({ ok: true, body: { status: "pending" } });
    expect(writes.map((w) => w.table)).not.toContain("partner_client_supplier_links");
    expect(writes.find((w) => w.table === "partner_invitations")?.values).toMatchObject({ client_id: null, sent_at: null });
    expect(queueEmail).not.toHaveBeenCalled();
  });

  it("reports an email that couldn't be queued and keeps the saved invitation's details", async () => {
    queueEmail.mockResolvedValue({ ok: false, error: "db down" });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const outcome = await createInvitation(input, context);
    expect(outcome).toMatchObject({
      ok: false,
      status: 500,
      body: { error: "Invitation saved but the email could not be queued: db down", invitation_id: "invitation-1" },
    });
  });

  it("stops if the supplier can't be created", async () => {
    answers.partner_suppliers = { data: null, error: { message: "duplicate key" } };
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const outcome = await createInvitation(input, context);
    expect(outcome).toEqual({ ok: false, status: 500, body: { error: "Failed to create partner supplier: duplicate key" } });
    expect(writes.map((w) => w.table)).toEqual(["partner_suppliers"]);
    expect(queueEmail).not.toHaveBeenCalled();
  });
});

describe("createInvitation: suppliers already on Varna", () => {
  it("previews the existing-supplier email when this email has submitted before", async () => {
    latestAssessment.mockResolvedValue({ invitationId: "inv-old", submittedAt: "2026-11-12T10:00:00Z" });
    const outcome = await createInvitation(input, { ...context, action: "preview" });
    expect(outcome).toMatchObject({ ok: true, kind: "preview", body: { email_kind: "existing" } });
    if (!outcome.ok || outcome.kind !== "preview") return;
    expect(outcome.body.preview_html).toContain("already completed a Varna assessment");
    expect(latestAssessment).toHaveBeenCalledWith(expect.anything(), " Asha@Example.com ");
  });

  it("sends the existing-supplier email and remembers which assessment can be copied", async () => {
    latestAssessment.mockResolvedValue({ invitationId: "inv-old", submittedAt: "2026-11-12T10:00:00Z" });
    const outcome = await createInvitation(input, context);
    expect(outcome).toMatchObject({ ok: true, body: { email_kind: "existing" } });
    expect(writes.find((w) => w.table === "partner_invitations")?.values).toMatchObject({ copy_from: "inv-old" });
    expect(queueEmail).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ text_body: expect.stringContaining("already completed a Varna assessment") as unknown }),
    );
  });

  it("new suppliers get the normal invite", async () => {
    const outcome = await createInvitation(input, context);
    expect(outcome).toMatchObject({ ok: true, body: { email_kind: "new" } });
    expect(writes.find((w) => w.table === "partner_invitations")?.values).toMatchObject({ copy_from: null });
  });

  it("sends nothing when it can't check, so nobody on Varna gets the normal invite", async () => {
    latestAssessment.mockRejectedValue(new Error("db down"));
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const outcome = await createInvitation(input, context);
    expect(outcome).toMatchObject({ ok: false, status: 500 });
    expect(writes).toEqual([]);
    expect(queueEmail).not.toHaveBeenCalled();
  });
});
