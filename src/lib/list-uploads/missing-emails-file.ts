import * as XLSX from "xlsx";
import type { ReviewSupplier } from "./types";

/**
 * The missing-emails Excel: a hotel's suppliers that have no usable email,
 * for the hotel to fill in and send back. The returned file is read by code
 * only (no AI): each row is matched by its Varna ID, never by name.
 */

/** Marks a file as ours, so a returned file is recognised. */
export const MISSING_EMAILS_MARKER = "varna-missing-emails-v1";
const SHEET = "Missing emails";
const ABOUT = "About";
const ID_HEADER = "Varna ID (don't change)";
const EMAIL_HEADER = "Email (please fill in)";

const COLUMNS = [
  ID_HEADER,
  "Company",
  "Brand",
  "Contact name",
  EMAIL_HEADER,
  "Phone",
  "City",
  "State",
  "Category",
  "Email in the list (not valid)",
  "Found in",
] as const;

type Supplier = Pick<
  ReviewSupplier,
  "id" | "company_name" | "brand_name" | "contact_name" | "email" | "phone" | "city" | "state" | "category" | "evidence"
>;

export function missingEmailsWorkbook(hotel: { id: string; name: string }, suppliers: readonly Supplier[]): Uint8Array {
  const rows = suppliers.map((s) => [
    s.id,
    s.company_name ?? "",
    s.brand_name ?? "",
    s.contact_name ?? "",
    "",
    s.phone ?? "",
    s.city ?? "",
    s.state ?? "",
    s.category ?? "",
    s.email ?? "",
    foundIn(s.evidence),
  ]);
  const sheet = XLSX.utils.aoa_to_sheet([[...COLUMNS], ...rows]);
  sheet["!cols"] = COLUMNS.map((c) => ({ wch: c === ID_HEADER ? 38 : Math.max(14, c.length + 2) }));
  const about = XLSX.utils.aoa_to_sheet([
    [MISSING_EMAILS_MARKER],
    [hotel.id],
    [`Suppliers of ${hotel.name} that have no usable email.`],
    [`Please fill in the "${EMAIL_HEADER}" column and send the file back. Don't change the Varna ID column.`],
  ]);
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, SHEET);
  XLSX.utils.book_append_sheet(book, about, ABOUT);
  return new Uint8Array(XLSX.write(book, { type: "array", bookType: "xlsx" }) as ArrayBuffer);
}

export function missingEmailsFileName(hotelName: string, date: Date): string {
  const safe = hotelName.replace(/[^\p{L}\p{N} _-]+/gu, "").trim() || "hotel";
  return `${safe} - missing emails ${date.toISOString().slice(0, 10)}.xlsx`;
}

export interface ReturnedEmails {
  hotelId: string;
  /** One per filled-in row, as typed (trimmed). */
  rows: { id: string; email: string; row: number }[];
}

/** The filled-in emails of a returned file, or null if it isn't our file. */
export function readReturnedEmails(bytes: Uint8Array): ReturnedEmails | null {
  let book: XLSX.WorkBook;
  try {
    book = XLSX.read(bytes, { type: "array" });
  } catch {
    return null;
  }
  const about = book.Sheets[ABOUT];
  const sheet = book.Sheets[SHEET];
  if (!about || !sheet) return null;
  const aboutRows = XLSX.utils.sheet_to_json<unknown[]>(about, { header: 1, raw: false });
  if (cellText(aboutRows[0]?.[0]) !== MISSING_EMAILS_MARKER) return null;
  const hotelId = cellText(aboutRows[1]?.[0]);
  if (!hotelId) return null;

  const table = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: false, defval: "" });
  const header = (table[0] ?? []).map((h) => String(h).trim());
  const idAt = header.indexOf(ID_HEADER);
  const emailAt = header.indexOf(EMAIL_HEADER);
  if (idAt === -1 || emailAt === -1) return null;

  const rows: ReturnedEmails["rows"] = [];
  table.slice(1).forEach((cells, i) => {
    const id = cellText(cells[idAt]);
    const email = cellText(cells[emailAt]);
    if (id && email) rows.push({ id, email, row: i + 2 });
  });
  return { hotelId, rows };
}

function cellText(value: unknown): string {
  return typeof value === "string" ? value.trim() : typeof value === "number" ? String(value) : "";
}

function foundIn(evidence: Supplier["evidence"] | null | undefined): string {
  if (!evidence) return "";
  const place = evidence.page ? `page ${String(evidence.page)}` : evidence.row ? `row ${String(evidence.row)}` : "";
  return [evidence.fileName, place].filter(Boolean).join(", ");
}
