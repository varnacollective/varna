import "server-only";
import { NO_HOTEL } from "./hotels";
import { getHotelSuppliers, listUploads } from "./hotel-queries";
import { compareLists, type ComparedField, type ListComparison, type Match } from "./list-updates";
import { getReviewSuppliers, getUpload } from "./queries";
import { changeSupplier, decideMany } from "./review";
import type { Decision } from "./types";

/**
 * An updated list from a hotel: compare it with the hotel's saved suppliers,
 * then put the new values on the saved suppliers and set the new list's
 * copies aside (rejected), so nobody is invited twice. Nothing is deleted,
 * and everything here can be undone.
 */

export type Compared = { ok: true; comparison: ListComparison; hotelId: string | null } | { ok: false; error: string };

export async function compareUpload(uploadId: string): Promise<Compared> {
  const upload = await getUpload(uploadId);
  if (!upload) return { ok: false, error: "There is no list with that id." };
  if (upload.status !== "review" && upload.status !== "done") return { ok: false, error: "This list hasn't been read yet." };
  const [fresh, uploads] = await Promise.all([getReviewSuppliers(uploadId), listUploads()]);
  const existing = (await getHotelSuppliers(upload.clientId ?? NO_HOTEL, uploads)).filter((s) => s.upload_id !== uploadId);
  const comparison = compareLists(
    fresh.filter((s) => !s.invitation_id && s.decision !== "rejected"),
    existing,
  );
  return { ok: true, comparison, hotelId: upload.clientId };
}

export interface Applied {
  updated: { listId: string; supplierId: string; company: string | null; before: Partial<Record<ComparedField, string | null>> }[];
  /** The new list's copies, set aside: their decision before. */
  setAside: { listId: string; supplierId: string; decision: Decision }[];
  skipped: { company: string | null; reason: string }[];
}

export async function applyUpdates(uploadId: string, userId: string, includePossible: boolean): Promise<{ ok: true; applied: Applied } | { ok: false; error: string }> {
  const compared = await compareUpload(uploadId);
  if (!compared.ok) return compared;
  const { comparison } = compared;
  const applied: Applied = { updated: [], setAside: [], skipped: [] };

  const toApply: Match[] = [...comparison.changed, ...(includePossible ? comparison.possible : [])];
  const done: Match[] = [...comparison.unchanged];
  for (const m of toApply) {
    if (m.existing.invitation_id) {
      applied.skipped.push({ company: m.existing.company_name, reason: "Already invited: its invitation has the old details." });
      continue;
    }
    const fields = Object.fromEntries(Object.entries(m.changes).map(([f, c]) => [f, c.to]));
    if (Object.keys(fields).length > 0) {
      const result = await changeSupplier(m.existing.upload_id, m.existing.id, { fields }, userId);
      if (!result.ok) {
        applied.skipped.push({ company: m.existing.company_name, reason: result.error });
        continue;
      }
      applied.updated.push({
        listId: m.existing.upload_id,
        supplierId: m.existing.id,
        company: m.existing.company_name,
        before: Object.fromEntries(Object.entries(m.changes).map(([f, c]) => [f, c.from])),
      });
    }
    done.push(m);
  }

  // The new list's copies of suppliers already saved: set aside, so they're never invited twice.
  const copies = done.map((m) => m.fresh);
  const fresh = new Map((await getReviewSuppliers(uploadId)).map((s) => [s.id, s.decision]));
  if (copies.length > 0) {
    const result = await decideMany(uploadId, copies.map((c) => c.id), "rejected", userId);
    for (const id of result.updated) applied.setAside.push({ listId: uploadId, supplierId: id, decision: fresh.get(id) ?? "pending" });
  }
  return { ok: true, applied };
}
