import * as XLSX from "xlsx";
import { describe, expect, it } from "vitest";
import { missingEmailsFileName, missingEmailsWorkbook, readReturnedEmails } from "@/lib/list-uploads/missing-emails-file";
import { evidence } from "../list-uploads/fixtures";

// Synthetic data only.
const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const supplier = (id: string, company: string) => ({
  id,
  company_name: company,
  brand_name: null,
  contact_name: "Asha Rao",
  email: "asha@",
  phone: "+919000000001",
  city: "Jaipur",
  state: "Rajasthan",
  category: "Textiles",
  evidence: evidence({ row: 7 }),
});
const hotel = { id: "CLT-001", name: "Example Inn" };

/** Fill in the email column the way a hotel would, then save. */
function fillIn(bytes: Uint8Array, emails: Record<number, string>): Uint8Array {
  const book = XLSX.read(bytes, { type: "array" });
  const sheet = book.Sheets["Missing emails"];
  if (!sheet) throw new Error("no sheet");
  for (const [row, email] of Object.entries(emails)) sheet[`E${row}`] = { t: "s", v: email };
  return new Uint8Array(XLSX.write(book, { type: "array", bookType: "xlsx" }) as ArrayBuffer);
}

describe("the missing-emails Excel", () => {
  it("lists each supplier with its Varna ID and where it was found, email left blank", () => {
    const book = XLSX.read(missingEmailsWorkbook(hotel, [supplier(A, "Example Handloom")]), { type: "array" });
    const rows = XLSX.utils.sheet_to_json<string[]>(book.Sheets["Missing emails"] ?? {}, { header: 1, defval: "" });
    expect(rows[0]).toContain("Email (please fill in)");
    expect(rows[1]?.[0]).toBe(A);
    expect(rows[1]?.[1]).toBe("Example Handloom");
    expect(rows[1]?.[4]).toBe("");
    expect(rows[1]?.[9]).toBe("asha@");
    expect(rows[1]?.at(-1)).toBe("vendors.xlsx, row 7");
  });

  it("reads back only the filled-in rows, with their Excel row numbers", () => {
    const bytes = missingEmailsWorkbook(hotel, [supplier(A, "One"), supplier(B, "Two")]);
    const returned = readReturnedEmails(fillIn(bytes, { 3: "  two@example.com " }));
    expect(returned).toEqual({ hotelId: "CLT-001", rows: [{ id: B, email: "two@example.com", row: 3 }] });
  });

  it("doesn't take a file that isn't ours", () => {
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([["Company", "Email"], ["X", "x@example.com"]]), "Missing emails");
    const other = new Uint8Array(XLSX.write(book, { type: "array", bookType: "xlsx" }) as ArrayBuffer);
    expect(readReturnedEmails(other)).toBeNull();
    expect(readReturnedEmails(new TextEncoder().encode("not a spreadsheet"))).toBeNull();
  });

  it("names the file after the hotel and the date, safely", () => {
    expect(missingEmailsFileName('Example "Inn"/Goa', new Date("2026-12-01T10:00:00Z"))).toBe("Example InnGoa - missing emails 2026-12-01.xlsx");
  });
});
