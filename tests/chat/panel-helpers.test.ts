import { describe, expect, it } from "vitest";
import { groupByDate, noteText } from "@/components/Chat/dates";
import { isSafeHref, parseBlocks, parseInline } from "@/components/Chat/markdown";

describe("the assistant's markdown", () => {
  it("keeps paragraphs and lists apart", () => {
    expect(parseBlocks("Done.\n\n- one\n- two\n1. first")).toEqual([
      { kind: "paragraph", inline: [{ kind: "text", text: "Done." }] },
      { kind: "list", ordered: false, items: [[{ kind: "text", text: "one" }], [{ kind: "text", text: "two" }]] },
      { kind: "list", ordered: true, items: [[{ kind: "text", text: "first" }]] },
    ]);
  });

  it("links only to dashboard pages; anything else stays text", () => {
    expect(parseInline("See **12** in [the list](/superadmin/partners/invitations/upload/x) or [this](https://evil.example)")).toEqual([
      { kind: "text", text: "See " },
      { kind: "bold", text: "12" },
      { kind: "text", text: " in " },
      { kind: "link", text: "the list", href: "/superadmin/partners/invitations/upload/x" },
      { kind: "text", text: " or " },
      { kind: "text", text: "this" },
    ]);
    expect(isSafeHref("/api/superadmin/list-uploads/missing-emails?hotel=CLT-001")).toBe(true);
    expect(isSafeHref("//evil.example/superadmin")).toBe(false);
    expect(isSafeHref("/superadmin//evil.example")).toBe(false);
    expect(isSafeHref("javascript:alert(1)")).toBe(false);
  });
});

describe("past chats", () => {
  it("groups by day, then by month", () => {
    const at = (updated_at: string) => ({ id: updated_at, title: "t", created_at: updated_at, updated_at });
    const groups = groupByDate(
      [at("2026-11-30T09:00:00"), at("2026-11-29T22:00:00"), at("2026-11-26T10:00:00"), at("2026-10-02T10:00:00")],
      new Date("2026-11-30T12:00:00"),
    );
    expect(groups.map((g) => [g.label, g.sessions.length])).toEqual([
      ["Today", 1],
      ["Yesterday", 1],
      ["Last 7 days", 1],
      ["October 2026", 1],
    ]);
  });

  it("shows dashboard notes as one short line, without ids or instructions", () => {
    const marker = "[Note from the dashboard, not typed by the user] ";
    expect(noteText(`${marker}The list a.csv (list_id 123, Example Inn) finished reading: 3 suppliers, 2 ready. Sum it up for the user.`)).toBe("a.csv has been read.");
    expect(noteText(`${marker}The list a.csv (list_id 123) could not be read: Not a spreadsheet.`)).toBe("a.csv could not be read: Not a spreadsheet.");
    expect(noteText(`${marker}The user confirmed "Send invitations to 2 suppliers in Example Inn". 2 invitation emails are queued and will go out shortly.`)).toBe(
      "You confirmed: Send invitations to 2 suppliers in Example Inn. 2 invitation emails are queued and will go out shortly.",
    );
    expect(noteText(`${marker}The user cancelled "Send invitations to 2 suppliers". Nothing was sent.`)).toBe("You cancelled: Send invitations to 2 suppliers. Nothing was sent.");
    expect(noteText(`${marker}The user pressed Undo on "Moved a list": it has been undone.`)).toBe("Undone: Moved a list.");
  });
});
