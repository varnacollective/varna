import { beforeEach, describe, expect, it, vi } from "vitest";

// Synthetic links only.
const maybeSingle = vi.fn();
const updateEq = vi.fn();
const update = vi.fn(() => ({ eq: updateEq }));
const selectEq = vi.fn(() => ({ maybeSingle }));
const select = vi.fn(() => ({ eq: selectEq }));
const from = vi.fn(() => ({ select, update }));
vi.mock("@/utils/supabase/admin", () => ({ createAdminClient: () => ({ from }) }));

const { checkLink, getAssessmentLink, markLinkSubmitted } = await import("@/lib/assessment-links");

const NOW = new Date("2026-11-29T12:00:00Z");
const UUID = "0b8f3c2e-1d4a-4f6b-9c7e-2a5d8e1f3b6c";

function link(overrides: Partial<{ status: string | null; expires_at: string | null }> = {}) {
  return {
    uuid: UUID,
    enterprise_name: "Example Weavers",
    status: "Pending",
    expires_at: "2026-12-01T00:00:00Z",
    ...overrides,
  };
}

describe("checkLink", () => {
  it("opens a pending link that has not expired", () => {
    expect(checkLink(link(), NOW).state).toBe("open");
  });

  it("reports a missing link", () => {
    expect(checkLink(null, NOW)).toEqual({ state: "not_found" });
  });

  it("closes an expired link", () => {
    expect(checkLink(link({ expires_at: "2026-11-29T11:59:59Z" }), NOW).state).toBe("expired");
  });

  it("closes a link at the exact expiry time", () => {
    expect(checkLink(link({ expires_at: NOW.toISOString() }), NOW).state).toBe("expired");
  });

  it("treats a link without an expiry date as expired", () => {
    expect(checkLink(link({ expires_at: null }), NOW).state).toBe("expired");
  });

  it("treats an unreadable expiry date as expired", () => {
    expect(checkLink(link({ expires_at: "not a date" }), NOW).state).toBe("expired");
  });

  it.each(["submitted", "Submitted", "Completed"])("closes a link with status %s", (status) => {
    expect(checkLink(link({ status }), NOW).state).toBe("submitted");
  });

  it("shows a submitted link as submitted even after it expires", () => {
    expect(checkLink(link({ status: "submitted", expires_at: "2020-01-01T00:00:00Z" }), NOW).state).toBe("submitted");
  });
});

describe("getAssessmentLink", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects ids that are not uuids without touching the database", async () => {
    for (const id of ["", "abc", `${UUID}x`, 42, null, undefined]) {
      expect(await getAssessmentLink(id, NOW)).toEqual({ state: "not_found" });
    }
    expect(from).not.toHaveBeenCalled();
  });

  it("reads exactly one link by uuid", async () => {
    maybeSingle.mockResolvedValue({ data: link(), error: null });
    const result = await getAssessmentLink(UUID, NOW);
    expect(from).toHaveBeenCalledWith("assessment_links");
    expect(selectEq).toHaveBeenCalledWith("uuid", UUID);
    expect(result.state).toBe("open");
  });

  it("reports an unknown uuid as not found", async () => {
    maybeSingle.mockResolvedValue({ data: null, error: null });
    expect(await getAssessmentLink(UUID, NOW)).toEqual({ state: "not_found" });
  });

  it("throws when the database fails", async () => {
    maybeSingle.mockResolvedValue({ data: null, error: { message: "down" } });
    await expect(getAssessmentLink(UUID, NOW)).rejects.toThrow("Could not read the assessment link.");
  });
});

describe("markLinkSubmitted", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("updates only the given link", async () => {
    updateEq.mockResolvedValue({ error: null });
    await markLinkSubmitted(UUID, NOW.toISOString());
    expect(update).toHaveBeenCalledWith({ status: "submitted", submitted_at: NOW.toISOString() });
    expect(updateEq).toHaveBeenCalledWith("uuid", UUID);
  });

  it("throws when the update fails", async () => {
    updateEq.mockResolvedValue({ error: { message: "down" } });
    await expect(markLinkSubmitted(UUID, NOW.toISOString())).rejects.toThrow("Could not mark");
  });
});
