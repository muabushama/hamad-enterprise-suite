import * as XLSX from "xlsx";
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
  return String(value ?? "").trim();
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

/**
 * وضع الاستبدال يبني الشيت من الملف لوحده: الأعمدة بترتيب الملف،
 * وأي عمود نظامي مش موجود في الملف يتخفى بدل ما يتحذف.
 */
function columnsFromHeaders(headers: string[], columns: PayrollSheetColumn[]): PayrollSheetColumn[] {
  const used = new Set<string>();
  const ordered: PayrollSheetColumn[] = [];
  headers.forEach((label, index) => {
    if (!label) return;
    const found =
      columns.find((c) => norm(c.label) === label && !used.has(c.key)) ||
      columns.find((c) => c.key === label && !used.has(c.key));
    if (found) {
      used.add(found.key);
      ordered.push({ ...found, hidden: false });
      return;
    }
    const key = `${newCustomColumnKey()}_${index}`;
    used.add(key);
    ordered.push({ key, label, custom: true });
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
  const mapped = headers.map((label, index) => {
    if (!label) return null;
    const found = nextCols.find((c) => !c.hidden && norm(c.label) === label);
    if (found) return found;
    const byKey = nextCols.find((c) => c.key === label);
    if (byKey) return byKey;
    const custom: PayrollSheetColumn = {
      key: `${newCustomColumnKey()}_${index}`,
      label,
      custom: true,
    };
    nextCols.push(custom);
    return custom;
  });

  const codeIdx = mapped.findIndex((c) => c?.key === "code");
  const nameIdx = mapped.findIndex((c) => c?.key === "name");
  const nextRows = existing.map((r) => ({ ...r, extra: { ...(r.extra || {}) } }));
  const used = new Set<string>();

  for (let i = 1; i < aoa.length; i += 1) {
    const line = (aoa[i] || []).map((v) => String(v ?? ""));
    if (line.every((v) => !norm(v))) continue;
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
      if (col.computed && !col.custom && !isCellFormula(raw)) continue;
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

export function parsePayrollXlsx(buffer: ArrayBuffer): unknown[][] {
  const wb = XLSX.read(buffer, { type: "array" });
  const name = wb.SheetNames[0];
  if (!name) return [];
  const sheet = wb.Sheets[name];
  return XLSX.utils.sheet_to_json(sheet, { header: 1, raw: false, defval: "" }) as unknown[][];
}
