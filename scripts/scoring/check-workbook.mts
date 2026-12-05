import * as XLSX from "xlsx";
import { calculateScore, INDICATORS, type IndicatorId, type ScoringInputs } from "../../src/lib/scoring/calculate";
import { CONDITIONS, EVIDENCE, TIERS, type ConditionIndicator } from "../../src/lib/scoring/framework";

/**
 * Checks the calculator against Varna's backend workbook: reads every row of
 * 2_ASSESSMENT_INPUTS, scores it, and compares each number with the values
 * the workbook's own formulas saved in 3_SCORES_SUMMARY. Prints only
 * enterprise IDs and numbers. The workbook holds real supplier data: keep it
 * outside the repo.
 * Run: npm run scoring:check -- <path to workbook.xlsx>
 */

const file = process.argv[2];
if (!file) {
  console.error("Usage: npm run scoring:check -- <workbook.xlsx>");
  process.exit(1);
}

XLSX.set_fs(await import("node:fs"));
const book = XLSX.readFile(file);

type Cell = string | number | boolean | null;
function rowsOf(name: string): Map<string, Record<string, Cell>> {
  const sheet = book.Sheets[name];
  if (!sheet) throw new Error(`Sheet ${name} not found`);
  const range = XLSX.utils.decode_range(sheet["!ref"] ?? "A1");
  const rows = new Map<string, Record<string, Cell>>();
  for (let r = 4; r <= range.e.r; r++) {
    const row: Record<string, Cell> = {};
    for (let c = 0; c <= range.e.c; c++) {
      const cell = sheet[XLSX.utils.encode_cell({ r, c })] as XLSX.CellObject | undefined;
      const value = cell?.v;
      row[XLSX.utils.encode_col(c)] = value === undefined || value === "" || value instanceof Date ? null : value;
    }
    const id = row.A;
    if (typeof id === "string" && /^[A-Z]+-\d+$/.test(id.trim())) rows.set(id.trim(), row);
  }
  return rows;
}

const inputs = rowsOf("2_ASSESSMENT_INPUTS");
const summary = rowsOf("3_SCORES_SUMMARY");

const INPUT_COLS: Record<IndicatorId, [string, string]> = {
  E1: ["F", "G"], E2: ["H", "I"], E3: ["J", "K"], E4: ["L", "M"], E5: ["N", "O"], E6: ["P", "Q"],
  S1: ["R", "S"], S2: ["T", "U"], S3: ["W", "X"], S4: ["Y", "Z"],
  G1: ["AA", "AB"], G2: ["AC", "AD"], G3: ["AE", "AF"],
  C1: ["AH", "AI"], C2: ["AJ", "AK"], C3: ["AL", "AM"],
  R1: ["AN", "AO"], R2: ["AP", "AQ"], R3: ["AR", "AS"], R4: ["AT", "AU"],
};
const EFFECTIVE_COLS: Record<IndicatorId, string> = {
  E1: "G", E2: "H", E3: "I", E4: "J", E5: "K", E6: "L", S1: "M", S2: "N", S3: "O", S4: "P",
  G1: "Q", G2: "R", G3: "S", C1: "T", C2: "U", C3: "V", R1: "AA", R2: "AB", R3: "AC", R4: "AD",
};

const text = (v: Cell | undefined) => (v === null || v === undefined ? null : String(v).trim());
const num = (v: Cell | undefined): number | null => (typeof v === "number" ? v : null);

let failures = 0;
let checked = 0;
for (const [id, row] of inputs) {
  const out = summary.get(id);
  const tier = text(row.E);
  if (!out || !TIERS.includes(tier as never)) {
    console.log(`${id}: skipped (no summary row or tier "${tier ?? ""}")`);
    continue;
  }
  const notes: string[] = [];
  const indicator = (ind: IndicatorId) => {
    const [inCol, evCol] = INPUT_COLS[ind];
    const rawInput = row[inCol] ?? null;
    const rawEvidence = text(row[evCol] ?? null);
    const ev = EVIDENCE.includes(rawEvidence as never) ? (rawEvidence as (typeof EVIDENCE)[number]) : null;
    if (rawEvidence !== null && ev === null) notes.push(`${ind} evidence "${rawEvidence}" not recognised (counts as None/Proxy)`);
    if (ind in CONDITIONS) {
      const options = Object.keys(CONDITIONS[ind as ConditionIndicator]);
      const value = text(rawInput);
      if (value !== null && !options.includes(value)) notes.push(`${ind} condition "${value}" not recognised (scores 0)`);
      return { input: value !== null && options.includes(value) ? value : null, evidence: ev };
    }
    if (rawInput !== null && typeof rawInput !== "number") notes.push(`${ind} input "${String(rawInput)}" is not a number`);
    return { input: num(rawInput), evidence: ev };
  };

  const scoring = {
    tier,
    craftLed: text(out.D) === "Y",
    materialInnovation: text(out.E) === "Y",
    womenLed: text(row.V) === "Y",
    ...Object.fromEntries(INDICATORS.map((ind) => [ind, indicator(ind)])),
    rk1Deduction: num(row.AV ?? null),
    rk3Deduction: num(row.AY ?? null),
  } as ScoringInputs;

  let result;
  try {
    result = calculateScore(scoring);
  } catch (error) {
    failures++;
    console.log(`${id}: inputs rejected: ${error instanceof Error ? error.message.slice(0, 300) : String(error)}`);
    continue;
  }
  checked++;

  const diffs: string[] = [];
  const same = (label: string, ours: Cell, theirs: Cell | undefined) => {
    const t = theirs === "N/A" || theirs === undefined ? null : theirs;
    const equal = typeof ours === "number" && typeof t === "number" ? Math.abs(ours - t) < 1e-9 : ours === t;
    if (!equal) diffs.push(`${label} ours ${String(ours)} vs workbook ${String(theirs)}`);
  };
  for (const ind of INDICATORS) same(ind, result.indicators[ind]?.effective ?? null, out[EFFECTIVE_COLS[ind]] ?? null);
  same("E", result.pillars.E, out.W ?? null);
  same("S", result.pillars.S, out.X ?? null);
  same("G", result.pillars.G, out.Y ?? null);
  same("C", result.pillars.C, out.Z ?? null);
  same("Readiness", result.readiness, out.AE ?? null);
  same("RK1", result.risk.RK1, out.AF ?? null);
  same("RK2", result.risk.RK2, out.AG ?? null);
  same("RK3", result.risk.RK3, out.AH ?? null);
  same("Risk", result.risk.score, out.AI ?? null);
  same("Impact", result.impact, out.AJ ?? null);
  same("Final", result.final, out.AK ?? null);
  same("Band", result.band, text(out.AL ?? null) === "Varna Leader" ? "Sutra Leader" : text(out.AL ?? null));
  same("Intersection", result.intersection, String(out.AM ?? "").startsWith("YES"));

  if (diffs.length > 0) failures++;
  const status = diffs.length === 0 ? "ok" : "DIFFERS";
  console.log(`${id}: ${status}  final ${result.final} ${result.band}${notes.length ? `  [${notes.join("; ")}]` : ""}`);
  for (const d of diffs) console.log(`    ${d}`);
}

console.log(`\n${checked} rows scored, ${failures} with differences or rejected.`);
process.exit(failures > 0 ? 1 : 0);
