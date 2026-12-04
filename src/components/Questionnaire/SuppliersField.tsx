"use client";

interface SupplierRow {
  name: string;
  location: string;
  supplies: string;
  isSelfSourced: boolean;
}

const ROWS = 3;

function rowsOf(value: unknown): SupplierRow[] {
  const saved = Array.isArray(value) ? value : [];
  return Array.from({ length: ROWS }, (_, i) => {
    const row: unknown = saved[i];
    const r = typeof row === "object" && row !== null ? (row as Record<string, unknown>) : {};
    const str = (k: string) => (typeof r[k] === "string" ? r[k] : "");
    return { name: str("name"), location: str("location"), supplies: str("supplies"), isSelfSourced: r.isSelfSourced === true };
  });
}

/** Three raw material suppliers: name, place, what they supply. */
export function SuppliersField({ value, onChange }: { value: unknown; onChange: (rows: SupplierRow[]) => void }) {
  const rows = rowsOf(value);
  const update = (index: number, patch: Partial<SupplierRow>) => onChange(rows.map((r, i) => (i === index ? { ...r, ...patch } : r)));

  return (
    <ol className="space-y-3">
      {rows.map((row, i) => {
        const id = (field: string) => `supplier-${String(i)}-${field}`;
        return (
          <li key={i} className="space-y-2 rounded-lg border border-[#E7DFD3] bg-[#FDFBF8] p-3">
            <p className="text-[13px] font-semibold text-[#6B6259]">Supplier {i + 1}</p>
            <div className="grid gap-2 sm:grid-cols-3">
              <div className="space-y-1">
                <label htmlFor={id("name")} className="text-[13px] text-[#4A433D]">Name</label>
                <input id={id("name")} className="inv-input" value={row.name} placeholder="e.g. Ramesh Textiles" onChange={(e) => update(i, { name: e.target.value })} />
              </div>
              <div className="space-y-1">
                <label htmlFor={id("location")} className="text-[13px] text-[#4A433D]">Place</label>
                <input id={id("location")} className="inv-input" value={row.location} placeholder="e.g. Ahmedabad, Gujarat" onChange={(e) => update(i, { location: e.target.value })} />
              </div>
              <div className="space-y-1">
                <label htmlFor={id("supplies")} className="text-[13px] text-[#4A433D]">What they supply</label>
                <input id={id("supplies")} className="inv-input" value={row.supplies} placeholder="e.g. Handspun cotton yarn" onChange={(e) => update(i, { supplies: e.target.value })} />
              </div>
            </div>
            <label className="flex items-center gap-2 text-[13px] text-[#4A433D]">
              <input type="checkbox" checked={row.isSelfSourced} onChange={(e) => update(i, { isSelfSourced: e.target.checked })} className="h-4 w-4 accent-[#9A4A2E]" />
              We source it ourselves (grow or collect it)
            </label>
          </li>
        );
      })}
    </ol>
  );
}
