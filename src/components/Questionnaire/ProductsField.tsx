"use client";

import { useId, useState } from "react";
import { AlertCircle, CheckCircle2, ChevronDown, Download, Loader2, Plus, Star, Trash2, Upload } from "lucide-react";
import {
  MAX_PRODUCTS,
  PRODUCT_FIELDS,
  emptyProduct,
  productProblems,
  productsOf,
  readProductSheet,
  templateRows,
  type Cell,
  type Product,
  type ProductField,
} from "@/lib/assessment/products";
import { PRODUCT_SHEET_REF } from "@/lib/assessment/documents";
import { uploadFile } from "@/components/invitation/upload-file";
import type { FieldContext } from "./QuestionField";
import { RequiredMark } from "./QuestionField";

interface Props extends Omit<FieldContext, "onChange" | "answers"> {
  value: unknown;
  onChange: (products: Product[]) => void;
}

/** The product line sheet: one card per product, typed in or read from the Excel sheet. */
export function ProductsField({ value, onChange, slug, documents, onDocumentsChange }: Props) {
  const products = productsOf(value);
  const [open, setOpen] = useState<number | null>(products.length === 0 ? null : products.findIndex((p) => productProblems(p).length > 0));
  const [sheetState, setSheetState] = useState<{ busy: boolean; message: string | null; error: string | null }>({ busy: false, message: null, error: null });
  const sheetInputId = useId();

  const save = (next: Product[]) => onChange(next);
  const update = (index: number, patch: Partial<Product>) => {
    save(
      products.map((p, i) => {
        if (i === index) return { ...p, ...patch };
        // Only one product can be the best-known one.
        return patch.hero === "Yes" ? { ...p, hero: "" } : p;
      }),
    );
  };
  const add = () => {
    save([...products, emptyProduct()]);
    setOpen(products.length);
  };
  const remove = (index: number) => {
    save(products.filter((_, i) => i !== index));
    setOpen(null);
  };

  async function downloadTemplate() {
    const XLSX = await import("xlsx");
    const sheet = XLSX.utils.aoa_to_sheet(templateRows());
    sheet["!cols"] = PRODUCT_FIELDS.map((f) => ({ wch: Math.max(14, Math.min(40, f.header.length + 2)) }));
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, "Products");
    XLSX.writeFile(book, "Varna product sheet.xlsx");
  }

  async function readSheet(file: File | undefined) {
    if (!file) return;
    setSheetState({ busy: true, message: null, error: null });
    try {
      const XLSX = await import("xlsx");
      const book = XLSX.read(await file.arrayBuffer());
      const sheets = book.SheetNames.map((name) => ({
        name,
        rows: XLSX.utils.sheet_to_json<Cell[]>(book.Sheets[name] ?? {}, { header: 1, blankrows: false, defval: null }),
      }));
      const result = readProductSheet(sheets);
      if (!result.ok) {
        setSheetState({ busy: false, message: null, error: result.error });
        return;
      }
      const room = MAX_PRODUCTS - products.length;
      const added = result.products.slice(0, room);
      save([...products, ...added]);
      setOpen(null);
      // The sheet is kept with their files, as the source of these rows.
      let kept = true;
      try {
        onDocumentsChange([...documents, await uploadFile(slug, PRODUCT_SHEET_REF, file, () => undefined)]);
      } catch {
        kept = false;
      }
      const parts = [`Added ${String(added.length)} product${added.length === 1 ? "" : "s"} from the sheet. Please check each one.`];
      if (result.skipped > 0) parts.push(`${String(result.skipped)} row${result.skipped === 1 ? "" : "s"} without a product name skipped.`);
      if (added.length < result.products.length) parts.push(`Only ${String(MAX_PRODUCTS)} products fit.`);
      if (!kept) parts.push("The file itself couldn't be saved; your products are.");
      setSheetState({ busy: false, message: parts.join(" "), error: null });
    } catch {
      setSheetState({ busy: false, message: null, error: "This file couldn't be read. Please upload the Excel sheet (.xlsx)." });
    }
  }

  return (
    <div className="space-y-4">
      {/* The Excel route, for suppliers with many products. */}
      <div className="space-y-2 rounded-lg border border-[#E7DFD3] bg-[#FDFBF8] p-3">
        <p className="text-[14px] text-[#4A433D]">Many products? Fill in our Excel sheet and upload it. The products appear below for you to check.</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => void downloadTemplate()} className="inv-btn-secondary !py-2 !text-[14px]">
            <Download className="h-4 w-4" aria-hidden="true" /> Download sheet
          </button>
          <input
            id={sheetInputId}
            type="file"
            accept=".xlsx,.csv"
            className="peer sr-only"
            disabled={sheetState.busy}
            onChange={(e) => {
              void readSheet(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <label htmlFor={sheetInputId} className="inv-btn-secondary cursor-pointer !py-2 !text-[14px] peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[#9A4A2E] peer-disabled:opacity-50">
            {sheetState.busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Upload className="h-4 w-4" aria-hidden="true" />}
            Upload filled sheet
          </label>
        </div>
        <div aria-live="polite">
          {sheetState.message && <p className="text-[13px] text-[#2D7D46]">{sheetState.message}</p>}
          {sheetState.error && (
            <p role="alert" className="flex items-start gap-1.5 text-[13px] text-[#B42318]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              {sheetState.error}
            </p>
          )}
        </div>
      </div>

      {products.length > 0 && (
        <ul className="space-y-2">
          {products.map((product, index) => (
            <ProductCard
              key={index}
              index={index}
              product={product}
              open={open === index}
              onToggle={() => setOpen(open === index ? null : index)}
              onChange={(patch) => update(index, patch)}
              onRemove={() => remove(index)}
            />
          ))}
        </ul>
      )}

      {products.length < MAX_PRODUCTS && (
        <button type="button" onClick={add} className="inv-btn-secondary w-full !py-2.5 sm:w-auto">
          <Plus className="h-4 w-4" aria-hidden="true" /> {products.length === 0 ? "Add a product" : "Add another product"}
        </button>
      )}
    </div>
  );
}

function ProductCard({
  index,
  product,
  open,
  onToggle,
  onChange,
  onRemove,
}: {
  index: number;
  product: Product;
  open: boolean;
  onToggle: () => void;
  onChange: (patch: Partial<Product>) => void;
  onRemove: () => void;
}) {
  const problems = productProblems(product);
  const panelId = `product-${String(index)}`;
  const name = product.name.trim() || `Product ${String(index + 1)}`;
  return (
    <li className="overflow-hidden rounded-lg border border-[#E7DFD3] bg-white">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={panelId}
        className="flex w-full items-center gap-3 px-3 py-3 text-left hover:bg-[#FAF7F2] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#9A4A2E]"
      >
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5 truncate text-[15px] font-medium text-[#1E1A16]">
            {product.hero === "Yes" && <Star className="h-4 w-4 shrink-0 fill-[#9A4A2E] text-[#9A4A2E]" aria-label="Best-known product" />}
            {name}
          </span>
          <span className={`flex items-center gap-1 text-[13px] ${problems.length === 0 ? "text-[#2D7D46]" : "text-[#9A4A2E]"}`}>
            {problems.length === 0 ? (
              <>
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> Complete
              </>
            ) : (
              `${String(problems.length)} to fill in`
            )}
          </span>
        </span>
        <ChevronDown className={`h-5 w-5 shrink-0 text-[#6B6259] transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
      </button>

      {open && (
        <div id={panelId} className="space-y-3 border-t border-[#E7DFD3] p-3 sm:p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            {PRODUCT_FIELDS.map((field) => (
              <ProductInput key={field.key} index={index} field={field} product={product} onChange={onChange} />
            ))}
          </div>
          {problems.length > 0 && (
            <ul className="list-disc space-y-0.5 pl-5 text-[13px] text-[#9A4A2E]">
              {problems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          )}
          <button type="button" onClick={onRemove} className="inv-btn-ghost !px-2 !text-[14px] hover:!text-[#C0392B]">
            <Trash2 className="h-4 w-4" aria-hidden="true" /> Remove {name}
          </button>
        </div>
      )}
    </li>
  );
}

function ProductInput({ index, field, product, onChange }: { index: number; field: ProductField; product: Product; onChange: (patch: Partial<Product>) => void }) {
  const id = `product-${String(index)}-${field.key}`;
  const value = product[field.key];
  const set = (v: string) => onChange({ [field.key]: v });
  const wide = field.kind === "textarea" || field.key === "name";

  if (field.kind === "hero") {
    return (
      <label className="flex items-center gap-2 self-end py-2 text-[14px] text-[#1E1A16] sm:col-span-2">
        <input type="checkbox" checked={value === "Yes"} onChange={(e) => set(e.target.checked ? "Yes" : "")} className="h-4 w-4 accent-[#9A4A2E]" />
        This is our best-known product (one only)
      </label>
    );
  }

  const listId = field.suggestions ? `${id}-options` : undefined;
  const hintId = field.hint ? `${id}-hint` : undefined;
  return (
    <div className={`space-y-1 ${wide ? "sm:col-span-2" : ""}`}>
      <label htmlFor={id} className="text-[14px] font-medium text-[#1E1A16]">
        {field.label}
        {field.required && <RequiredMark />}
      </label>
      {field.kind === "textarea" ? (
        <textarea id={id} rows={3} className="inv-textarea" value={value} aria-describedby={hintId} onChange={(e) => set(e.target.value)} />
      ) : (
        <input
          id={id}
          className="inv-input"
          value={value}
          placeholder={field.placeholder ?? (field.suggestions ? "Pick or type your own" : undefined)}
          inputMode={field.kind === "number" ? "decimal" : undefined}
          list={listId}
          aria-describedby={hintId}
          onChange={(e) => set(e.target.value)}
        />
      )}
      {listId && (
        <datalist id={listId}>
          {field.suggestions?.map((s) => <option key={s} value={s} />)}
        </datalist>
      )}
      {field.hint && (
        <p id={hintId} className="text-[12px] text-[#6B6259]">
          {field.hint}
        </p>
      )}
    </div>
  );
}
