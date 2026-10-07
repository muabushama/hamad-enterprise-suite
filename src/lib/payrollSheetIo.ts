import * as XLSX from "xlsx";
import { DEFAULT_SALARY_COLUMN_LABELS } from "@/lib/payrollColumnLabels";
import { recomputeNet, type PayrollStoredRow } from "@/lib/payrollStorage";
import {
  isCellFormula,
  newCustomColumnKey,
  payrollCellValue,
  payrollPatchFromCell,
  visiblePayrollSheetColumns,
  type PayrollSheetColumn,
} from "@/lib/payrollSheetLayout";

function norm(value: unknown): string {
  return String(value ?? "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** توحيد العربية للمقارنة: أ/إ/آ→ا ، ى→ي ، ة→ه */
export function foldPayrollHeader(value: unknown): string {
  return norm(value)
    .replace(/[\u064B-\u065F\u0670]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .toLowerCase();
}

const HEADER_ALIAS_LIST: Array<[string, string]> = [
  ["كود الموظف", "code"],
  ["كود العامل", "code"],
  ["الكود", "code"],
  ["كود", "code"],
  ["رقم الموظف", "code"],
  ["الاسم", "name"],
  ["اسم الموظف", "name"],
  ["اسم العامل", "name"],
  ["اسم", "name"],
  ["الوظيفه", "jobTitle"],
  ["المسمي الوظيفي", "jobTitle"],
  ["الاجر التاميني", "insuredSalary"],
  ["الراتب الاساسي التاميني", "insuredSalary"],
  ["الاجر الاساسي", "baseSalary"],
  ["الراتب الاساسي", "baseSalary"],
  ["الراتب الاساسي للعامل (صافي)", "baseSalary"],
  ["بدلات غير خاضعه تامينات", "allowance1"],
  ["بدلات", "allowance1"],
  ["حافز عمل", "incentiveFixed"],
  ["حوافز", "incentiveFixed"],
  ["مكافاه شهريه", "bonuses"],
  ["مكافئه عينيه", "bonuses"],
  ["مكافاه عينيه", "bonuses"],
  ["مكافاه اتمام اعمال", "grants"],
  ["اعمال داخليه", "grants"],
  ["حافز اجر يومي زائد", "overtimePay"],
  ["ساعات عمل اضافيه", "overtimePay"],
  ["ساعات غمل اضافيه", "overtimePay"],
  ["اجمالي الاضافي", "totalExtra"],
  ["الراتب المستحق", "totalSalaryAllowances"],
  ["اجمالي الاستحقاقات", "totalSalaryAllowances"],
  ["الاجر الشامل", "totalSalaryAllowances"],
  ["اضافي باسم العامل", "workRelated"],
  ["مسحوبات", "withdrawals"],
  ["سداد مديونيه", "debtRepayment"],
  ["تامينات", "insuranceAmount"],
  ["التامينات", "insuranceAmount"],
  ["مبلغ التامين", "insuranceAmount"],
  ["اسر الشهداء", "martyrsWage"],
  ["مساهمه صندوق اسر الشهداء", "martyrsWage"],
  ["مساهمه اسر الشهداء", "martyrsWage"],
  ["عدد الجزاءات", "penaltyDays"],
  ["عدد ايام الغياب والتاخيرات", "absenceDelayDays"],
  ["اجمالي قيمه الجزاء والغياب", "totalPenaltyAbsence"],
  ["اجمالي المستقطع + الاضافي", "totalDeductedPlusExtra"],
  ["اجمالي الاستقطاعات", "totalDeductedPlusExtra"],
  ["الصافي المنصرف", "net"],
  ["صافي الراتب", "net"],
  ["صافي اليد", "net"],
  ["الاعفاء الشخصي الشهري", "monthlyPersonalExemption"],
  ["الاعفاء الشخصي", "monthlyPersonalExemption"],
  ["وعاء الفتره", "monthlyTaxableBase"],
  ["وعاء سنوي", "annualTaxableBase"],
  ["وعاء السنه", "annualTaxableBase"],
  ["ضريبه السنه", "annualTax"],
  ["ضريبه الفتره", "monthlyIncomeTax"],
  ["الضريبه المسدده", "paidTax"],
  ["الفروق", "taxDifference"],
];

const HEADER_ALIASES = new Map(HEADER_ALIAS_LIST.map(([label, key]) => [foldPayrollHeader(label), key]));
const SKIP_ROW_LABELS = new Set([
  "الاجمالي",
  "اجمالي",
  "الاجماليات",
  "صافي الاجمالي",
  "المجموع",
  "total",
]);

function defaultLabelByKey(key: string): string {
  return foldPayrollHeader(DEFAULT_SALARY_COLUMN_LABELS[key] || key);
}

export function resolvePayrollHeaderKey(
  label: string,
  columns: PayrollSheetColumn[],
  used = new Set<string>(),
): string | null {
  const folded = foldPayrollHeader(label);
  if (!folded) return null;
  const unused = columns.filter((c) => !used.has(c.key));
  const exact = unused.find((c) => foldPayrollHeader(c.label) === folded);
  if (exact) return exact.key;
  const byKey = unused.find((c) => foldPayrollHeader(c.key) === folded);
  if (byKey) return byKey.key;
  const byDefault = unused.find((c) => defaultLabelByKey(c.key) === folded);
  if (byDefault) return byDefault.key;
  const aliased = HEADER_ALIASES.get(folded);
  if (aliased && unused.some((c) => c.key === aliased)) return aliased;
  const contains = unused.filter((c) => {
    const lab = foldPayrollHeader(c.label);
    const def = defaultLabelByKey(c.key);
    return (lab && (folded.includes(lab) || lab.includes(folded))) || (def && (folded.includes(def) || def.includes(folded)));
  });
  if (contains.length === 1) return contains[0].key;
  return null;
}

export function payrollSheetToAoA(rows: PayrollStoredRow[], columns: PayrollSheetColumn[]): string[][] {
  const visible = visiblePayrollSheetColumns(columns);
  const header = visible.map((c) => c.label);
  const body = rows.map((row) => visible.map((col) => payrollCellValue(row, col)));
  return [header, ...body];
}

export function createBlankPayrollRow(name = "موظف جديد", code = ""): PayrollStoredRow {
  return recomputeNet({
    id: `payrow_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    name: name || "موظف جديد",
    code: code || "",
    rowVersion: 1,
    updatedAtMs: Date.now(),
    source: "system",
    baseSalary: "0",
    incentives: "0",
    deductions: "0",
    extraIncentive: "0",
    extraDeduction: "0",
    tax: "0",
    insurance: "0",
    net: "0",
    jobTitle: "",
    allowance1: "0",
    incentiveFixed: "0",
    bonuses: "0",
    grants: "0",
    overtimePay: "0",
    workRelated: "0",
    withdrawals: "0",
    debtRepayment: "0",
  });
}

function blankPayrollRow(id: string, name: string, code?: string): PayrollStoredRow {
  return { ...createBlankPayrollRow(name, code), id };
}

export type PayrollImportMode = "merge" | "replace";

function resolveMappedColumn(
  label: string,
  columns: PayrollSheetColumn[],
  used: Set<string>,
  index: number,
): PayrollSheetColumn | null {
  if (!label) return null;
  const key = resolvePayrollHeaderKey(label, columns, used);
  if (key) {
    const found = columns.find((c) => c.key === key);
    if (found) {
      used.add(found.key);
      return { ...found, hidden: false, label: found.label || label };
    }
  }
  const custom: PayrollSheetColumn = { key: `${newCustomColumnKey()}_${index}`, label, custom: true };
  used.add(custom.key);
  return custom;
}

/**
 * وضع الاستبدال يبني الشيت من الملف لوحده: الأعمدة بترتيب الملف،
 * وأي عمود نظامي مش موجود في الملف يتخفى بدل ما يتحذف.
 */
function columnsFromHeaders(headers: string[], columns: PayrollSheetColumn[]): PayrollSheetColumn[] {
  const used = new Set<string>();
  const ordered: PayrollSheetColumn[] = [];
  headers.forEach((label, index) => {
    const mapped = resolveMappedColumn(label, columns, used, index);
    if (mapped) ordered.push(mapped);
  });
  const rest = columns.filter((c) => !used.has(c.key)).map((c) => ({ ...c, hidden: true }));
  return ordered.length ? [...ordered, ...rest] : columns;
}

export function mergeImportedPayrollSheet(
  existing: PayrollStoredRow[],
  columns: PayrollSheetColumn[],
  aoa: unknown[][],
  mode: PayrollImportMode = "merge",
): { rows: PayrollStoredRow[]; columns: PayrollSheetColumn[] } {
  if (!aoa.length) return { rows: existing, columns };
  const headers = (aoa[0] || []).map((h) => norm(h));
  if (mode === "replace") {
    const replaced = columnsFromHeaders(headers, columns);
    return mergeImportedPayrollSheet([], replaced, aoa, "merge");
  }
  const nextCols = [...columns];
  const usedKeys = new Set<string>();
  const mapped = headers.map((label, index) => {
    if (!label) return null;
    const visiblePool = nextCols.filter((c) => !c.hidden || usedKeys.has(c.key));
    const key = resolvePayrollHeaderKey(label, visiblePool.length ? visiblePool : nextCols, usedKeys);
    if (key) {
      const found = nextCols.find((c) => c.key === key);
      if (found) {
        usedKeys.add(found.key);
        found.hidden = false;
        return found;
      }
    }
    const custom: PayrollSheetColumn = {
      key: `${newCustomColumnKey()}_${index}`,
      label,
      custom: true,
    };
    nextCols.push(custom);
    usedKeys.add(custom.key);
    return custom;
  });

  const codeIdx = mapped.findIndex((c) => c?.key === "code");
  const nameIdx = mapped.findIndex((c) => c?.key === "name");
  const nextRows = existing.map((r) => ({ ...r, extra: { ...(r.extra || {}) } }));
  const used = new Set<string>();

  for (let i = 1; i < aoa.length; i += 1) {
    const line = (aoa[i] || []).map((v) => String(v ?? ""));
    if (line.every((v) => !norm(v))) continue;
    if (isPayrollTotalLine(line, headers)) continue;
    const code = codeIdx >= 0 ? norm(line[codeIdx]) : "";
    const name = nameIdx >= 0 ? norm(line[nameIdx]) : "";
    let row =
      (code ? nextRows.find((r) => !used.has(r.id) && norm(r.code || "") === code) : undefined) ||
      (name ? nextRows.find((r) => !used.has(r.id) && norm(r.name) === name) : undefined);
    if (!row) {
      row = blankPayrollRow(`imp-${code || String(i)}-${Date.now().toString(36)}`, name || `صف ${i}`, code);
      nextRows.push(row);
    }
    used.add(row.id);
    for (let c = 0; c < mapped.length; c += 1) {
      const col = mapped[c];
      if (!col) continue;
      const raw = line[c] ?? "";
      if (!norm(raw) && !isCellFormula(raw)) continue;
      const patch = payrollPatchFromCell(row, col, raw);
      if (!patch) continue;
      if (patch.extra) row.extra = { ...(row.extra || {}), ...patch.extra };
      const { extra: _extra, ...rest } = patch;
      Object.assign(row, rest);
    }
  }

  return {
    rows: nextRows.map((r) => recomputeNet(r)),
    columns: nextCols,
  };
}

export function downloadPayrollXlsx(rows: PayrollStoredRow[], columns: PayrollSheetColumn[], filename: string) {
  const aoa = payrollSheetToAoA(rows, columns);
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "مرتبات");
  XLSX.writeFile(wb, filename);
}

function excelCellText(cell: XLSX.CellObject | undefined): string {
  if (!cell) return "";
  if (cell.t === "n" && cell.v != null && cell.v !== "") return String(cell.v);
  if (cell.t === "b") return cell.v ? "TRUE" : "FALSE";
  if (cell.t === "d" && cell.v instanceof Date) return cell.v.toISOString().slice(0, 10);
  const text = norm(cell.w ?? cell.v ?? "");
  if (text && text !== "-") return text;
  if (typeof cell.f === "string" && cell.f.trim()) {
    return cell.f.trim().startsWith("=") ? cell.f.trim() : `=${cell.f.trim()}`;
  }
  return text === "-" ? "" : text;
}

function sheetRow(sheet: XLSX.WorkSheet, r: number, c0: number, c1: number): string[] {
  const row: string[] = [];
  for (let c = c0; c <= c1; c += 1) row.push(excelCellText(sheet[XLSX.utils.encode_cell({ r, c })]));
  return row;
}

function headerScore(cells: string[]): number {
  let score = 0;
  for (const cell of cells) {
    const folded = foldPayrollHeader(cell);
    if (!folded) continue;
    if (HEADER_ALIASES.has(folded) || Object.values(DEFAULT_SALARY_COLUMN_LABELS).some((l) => foldPayrollHeader(l) === folded)) {
      score += 4;
    } else if (/(كود|اسم|راتب|اجر|حافز|بدل|استحقاق|استقطاع|تامين|ضريبه|وعاء|صافي|وظيف|موظف)/.test(folded)) {
      score += 2;
    } else if (!/^\d/.test(folded) && folded.length >= 2) {
      score += 1;
    }
  }
  return score;
}

function isHeaderRow(cells: string[]): boolean {
  if (filledCount(cells) < 5 || headerScore(cells) < 10) return false;
  const stub = headerColumnsStub();
  const used = new Set<string>();
  const keys = cells.map((cell) => resolvePayrollHeaderKey(cell, stub, used)).filter(Boolean);
  return keys.some((key) => key === "code" || key === "name") && keys.length >= 3;
}

function isPayrollTotalLine(line: string[], headers?: string[]): boolean {
  const texts = line.map(foldPayrollHeader).filter(Boolean);
  if (!texts.length) return true;
  const first = texts[0];
  if (SKIP_ROW_LABELS.has(first) || first.startsWith("اجمالي الاجور") || first.startsWith("نموذج السداد")) return true;
  if (headers) {
    const codeIdx = headers.findIndex((h) => resolvePayrollHeaderKey(h, headerColumnsStub()) === "code");
    const nameIdx = headers.findIndex((h) => resolvePayrollHeaderKey(h, headerColumnsStub()) === "name");
    const code = codeIdx >= 0 ? foldPayrollHeader(line[codeIdx]) : "";
    const name = nameIdx >= 0 ? foldPayrollHeader(line[nameIdx]) : "";
    if (!code && !name && texts.length <= 2 && texts.some((t) => SKIP_ROW_LABELS.has(t) || t.includes("اجمالي"))) return true;
  }
  return false;
}

function headerColumnsStub(): PayrollSheetColumn[] {
  return Object.keys(DEFAULT_SALARY_COLUMN_LABELS).map((key) => ({
    key,
    label: DEFAULT_SALARY_COLUMN_LABELS[key],
  }));
}

function filledCount(cells: string[]): number {
  return cells.filter((c) => norm(c)).length;
}

type ExtractedTable = { headers: string[]; rows: string[][] };

function extractPayrollTables(sheet: XLSX.WorkSheet): ExtractedTable[] {
  if (!sheet["!ref"]) return [];
  const range = XLSX.utils.decode_range(sheet["!ref"]);
  const tables: ExtractedTable[] = [];
  let r = range.s.r;
  while (r <= range.e.r) {
    const cells = sheetRow(sheet, r, range.s.c, range.e.c);
    if (!isHeaderRow(cells)) {
      r += 1;
      continue;
    }
    const headers = cells.map((c) => norm(c));
    r += 1;
    while (r <= range.e.r && filledCount(sheetRow(sheet, r, range.s.c, range.e.c)) === 0) r += 1;
    const rows: string[][] = [];
    while (r <= range.e.r) {
      const data = sheetRow(sheet, r, range.s.c, range.e.c);
      if (isHeaderRow(data)) break;
      if (filledCount(data) === 0) {
        const peek = r + 1 <= range.e.r ? sheetRow(sheet, r + 1, range.s.c, range.e.c) : [];
        if (filledCount(peek) === 0 || isHeaderRow(peek)) {
          r += 1;
          break;
        }
      }
      if (!isPayrollTotalLine(data, headers) && filledCount(data) >= 2) rows.push(data);
      r += 1;
    }
    if (rows.length) tables.push(compactTable({ headers, rows }));
  }
  return tables;
}

function tableAliasHits(headers: string[]): number {
  const used = new Set<string>();
  const stub = headerColumnsStub();
  let hits = 0;
  for (const header of headers) {
    const key = resolvePayrollHeaderKey(header, stub, used);
    if (!key) continue;
    used.add(key);
    hits += 1;
    if (key === "baseSalary") hits += 12;
    if (key === "net") hits += 8;
    if (key === "overtimePay" || key === "grants" || key === "bonuses") hits += 4;
  }
  return hits;
}

function compactTable(table: ExtractedTable): ExtractedTable {
  const keep = table.headers.map((header, i) => ({ header: norm(header), i })).filter((x) => x.header);
  return {
    headers: keep.map((x) => x.header),
    rows: table.rows.map((row) => keep.map((x) => row[x.i] ?? "")),
  };
}

function mergeExtractedTables(tables: ExtractedTable[]): unknown[][] {
  if (!tables.length) return [];
  const ranked = [...tables].sort((a, b) => {
    const hit = tableAliasHits(b.headers) - tableAliasHits(a.headers);
    if (hit) return hit;
    return b.rows.length - a.rows.length;
  });
  const primary = ranked[0];
  if (ranked.length === 1) return [primary.headers, ...primary.rows];

  const stub = headerColumnsStub();
  const headerKeys = (headers: string[]) => headers.map((h) => resolvePayrollHeaderKey(h, stub) || foldPayrollHeader(h) || h);
  const codePos = (headers: string[]) => headers.findIndex((_, i) => headerKeys(headers)[i] === "code");
  const namePos = (headers: string[]) => headers.findIndex((_, i) => headerKeys(headers)[i] === "name");

  const extras: string[] = [];
  for (const table of ranked.slice(1)) {
    const keys = headerKeys(table.headers);
    table.headers.forEach((header, i) => {
      if (!header) return;
      const key = keys[i];
      const already = primary.headers.some((h, j) => (headerKeys(primary.headers)[j] || foldPayrollHeader(h)) === key);
      if (!already && !extras.includes(header)) extras.push(header);
    });
  }
  const headers = [...primary.headers, ...extras];
  const rowsById = new Map<string, string[]>();
  const rowOrder: string[] = [];

  const applyTable = (table: ExtractedTable, isPrimary: boolean) => {
    const keys = headerKeys(table.headers);
    const cIdx = codePos(table.headers);
    const nIdx = namePos(table.headers);
    for (const line of table.rows) {
      const code = cIdx >= 0 ? norm(line[cIdx]) : "";
      const name = nIdx >= 0 ? norm(line[nIdx]) : "";
      const id = code ? `c:${code}` : name ? `n:${name}` : "";
      if (!id) continue;
      let row = rowsById.get(id);
      if (!row) {
        row = headers.map(() => "");
        rowsById.set(id, row);
        rowOrder.push(id);
      }
      table.headers.forEach((header, i) => {
        const value = line[i] ?? "";
        if (!norm(value) && !isCellFormula(value)) return;
        let dest = -1;
        if (isPrimary) dest = i;
        else {
          const key = keys[i];
          dest = headers.findIndex((h, j) => {
            const hk = headerKeys(headers)[j] || foldPayrollHeader(h);
            return hk === key || foldPayrollHeader(h) === foldPayrollHeader(header);
          });
        }
        if (dest < 0) return;
        if (!norm(row![dest])) row![dest] = value;
      });
    }
  };

  applyTable(primary, true);
  for (const table of ranked.slice(1)) applyTable(table, false);
  return [headers, ...rowOrder.map((id) => rowsById.get(id) || [])];
}

export function parsePayrollXlsx(buffer: ArrayBuffer | Uint8Array): unknown[][] {
  const data = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const wb = XLSX.read(data, { type: "array", cellFormula: true, cellDates: true });
  let best: unknown[][] = [];
  let bestScore = -1;
  for (const name of wb.SheetNames) {
    const sheet = wb.Sheets[name];
    if (!sheet) continue;
    const tables = extractPayrollTables(sheet);
    const aoa = mergeExtractedTables(tables);
    const score = aoa.length + (aoa[0]?.length || 0) + tableAliasHits((aoa[0] || []).map((h) => String(h)));
    if (score > bestScore) {
      best = aoa;
      bestScore = score;
    }
  }
  if (best.length) return best;

  const fallback = wb.Sheets[wb.SheetNames[0]];
  if (!fallback) return [];
  return XLSX.utils.sheet_to_json(fallback, { header: 1, raw: false, defval: "" }) as unknown[][];
}
