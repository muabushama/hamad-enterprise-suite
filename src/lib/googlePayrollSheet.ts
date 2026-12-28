import * as XLSX from "xlsx";
import { formulaExtraKey, isCellFormula, payrollCellDisplayValue, defaultPayrollSheetColumns } from "@/lib/payrollSheetLayout";
import { recomputeNet } from "@/lib/payrollStorage";
import {
  formulaForGoogleColumn,
  GOOGLE_DATA_START_ROW,
  GOOGLE_PAYROLL_SHEET_NAME,
  googlePayrollColumns,
  googleVisibleColumns,
  isGoogleComputedKey,
  isGoogleIdentityKey,
  isGoogleSystemKey,
  isLegacyGoogleFormula,
  isStaleGoogleComputedFormula,
  mapHeadersToKeys,
  requiredGoogleColumnKeys,
  type GooglePayrollColumn,
} from "@/lib/googlePayrollColumns";
import { isFormulaError } from "@/lib/googlePayrollDiff";
import {
  loadLatestLinkedGoogleRun,
  type GooglePayrollRow,
  type GooglePayrollRun,
  type GoogleSheetColumnMeta,
} from "@/lib/googlePayrollStorage";
import { mergeImportedPayrollSheet, parsePayrollXlsx } from "@/lib/payrollSheetIo";
import { fmtMoney, n, parsePayrollJsonNumber } from "@/lib/islamPayrollEngine";
import { isRedSheetColor, isYellowSheetColor } from "@/lib/sheetColors";

export type GoogleCell = {
  input: string;
  formula?: string;
  effective?: string;
};

export function googleSheetTitle(periodKey: string, monthLabel: string, year: number, branch?: string) {
  const base = `مرتبات - ${monthLabel} ${year}`;
  return branch ? `${branch} - ${base}` : base;
}

export function buildGoogleHeaderRows(columns = googlePayrollColumns()): string[][] {
  return [columns.map((c) => c.label), columns.map((c) => c.key)];
}

export function valueForGoogleCell(row: GooglePayrollRow, col: GooglePayrollColumn, row1: number): string | number {
  if (col.key === "employee_id") return row.employeeId || row.id;
  if (col.key === "payroll_row_id") return row.payrollRowId;
  if (col.key === "payment_status") return row.paymentStatus || "";
  if (col.key === "paid_amount") {
    const paid = parsePayrollJsonNumber(row.paidAmount || "0");
    return paid ?? (row.paidAmount || "0");
  }
  if (col.key === "remaining_amount") {
    const remain = parsePayrollJsonNumber(row.remainingAmount || row.net || "0");
    return remain ?? (row.remainingAmount || row.net || "0");
  }
  const formula = row.formulas?.[col.key] || formulaForGoogleColumn(col.key, row1);
  if (formula) return formula;
  const stored = row.extra?.[formulaExtraKey(col.key)];
  if (isCellFormula(String(stored || ""))) return String(stored);
  const text = payrollCellDisplayValue(row, col, googlePayrollColumns(), row1 - GOOGLE_DATA_START_ROW);
  if (isGoogleIdentityKey(col.key) || col.key === "code" || col.key === "name" || col.key === "jobTitle") {
    return text;
  }
  return parsePayrollJsonNumber(text) ?? text;
}

export function buildGoogleDataRows(rows: GooglePayrollRow[], columns = googlePayrollColumns()): (string | number)[][] {
  return rows.map((row, index) => {
    const row1 = GOOGLE_DATA_START_ROW + index;
    return columns.map((col) => valueForGoogleCell(row, col, row1));
  });
}

const PAYMENT_LABELS = new Set(["غير مصروف", "مصروف", "مصروف جزئياً", "مصروف جزئيا", "Paid", "paid", "PAID"]);

/** عمود «حالة الصرف» نصّي — أي رقم أو قيمة غريبة تُقرأ كغير مصروف */
export function googlePaymentLabel(value?: string): string {
  const text = String(value || "").trim();
  return PAYMENT_LABELS.has(text) ? text : "غير مصروف";
}

/** يشيل المعادلات المزاحة القديمة عشان الدفعة الجديدة تكتب معادلات صحيحة */
export function stripLegacyGoogleFormulas(rows: GooglePayrollRow[]): { rows: GooglePayrollRow[]; repaired: boolean } {
  let repaired = false;
  const next = rows.map((row, index) => {
    const row1 = GOOGLE_DATA_START_ROW + index;
    const formulas = { ...(row.formulas || {}) };
    const extra = { ...(row.extra || {}) } as Record<string, string>;
    let touched = false;
    for (const [key, formula] of Object.entries(formulas)) {
      if (!isStaleGoogleComputedFormula(key, row1, formula) && !isLegacyGoogleFormula(key, row1, formula)) continue;
      delete formulas[key];
      delete extra[formulaExtraKey(key)];
      touched = true;
    }
    if (!touched) return row;
    repaired = true;
    return { ...row, formulas, extra } as GooglePayrollRow;
  });
  return { rows: next, repaired };
}

export type GoogleSheetColumn = GoogleSheetColumnMeta;

export const GOOGLE_SHEET_TEXT_KEYS = new Set(["code", "name", "jobTitle", "payment_status"]);

/** قيمة الخلية زي ما الشيت حسبها، وإلا القيمة المحفوظة على الصف */
export function sheetCellValue(row: GooglePayrollRow, key: string): string {
  const computed = row.computed?.[key];
  if (computed != null && String(computed).trim() !== "") return String(computed);
  const extra = row.extra?.[key];
  if (extra != null && String(extra).trim() !== "") return String(extra);
  const value = (row as Record<string, unknown>)[key];
  return value == null ? "" : String(value);
}

/** صف البون من الشيت: القيم المحسوبة في Google تغلب كشف المرتبات المحلي */
export function hydratePayrollRowFromGoogle(row: GooglePayrollRow): GooglePayrollRow {
  const computed = row.computed || {};
  const next: Record<string, unknown> = { ...row, extra: { ...(row.extra || {}) } };
  for (const [key, raw] of Object.entries(computed)) {
    if (isGoogleIdentityKey(key)) continue;
    const value = String(raw ?? "").trim();
    if (!value || isFormulaError(value)) continue;
    next[key] = value;
    (next.extra as Record<string, string>)[key] = value;
  }
  return next as GooglePayrollRow;
}

export function displaySheetCell(value: string, key: string) {
  if (!value || GOOGLE_SHEET_TEXT_KEYS.has(key)) return value;
  return /^-?\d+(\.\d+)?$/.test(value.trim()) ? fmtMoney(n(value)) : value;
}

export function buildGoogleSheetColumns(headers: string[], keys: string[], headerBg: string[] = []): GoogleSheetColumn[] {
  return keys.map((key, index) => ({
    index,
    letter: colLetter(index),
    key,
    header: String(headers[index] ?? "").replace(/\s+/g, " ").trim() || key,
    headerColor: headerBg[index] || undefined,
    isYellow: isYellowSheetColor(headerBg[index]),
    system: isGoogleSystemKey(key),
    identity: isGoogleIdentityKey(key),
  }));
}

/** عواميد الشيت للعرض: من Google لو موجودة، وإلا من آخر شيت مربوط، وإلا التخطيط الكامل */
export function displayGoogleSheetColumns(run?: GooglePayrollRun | null): GoogleSheetColumn[] {
  const fromRun = (run?.sheetColumns || []).filter((col) => !col.identity);
  if (fromRun.length) return fromRun;
  const latest = loadLatestLinkedGoogleRun(run?.periodKey);
  const fromLatest = (latest?.sheetColumns || []).filter((col) => !col.identity);
  if (fromLatest.length) return fromLatest;
  const keys: string[] = [];
  const headers: string[] = [];
  for (const col of googleVisibleColumns()) {
    keys.push(col.key);
    headers.push(col.label);
  }
  const seen = new Set(keys);
  for (const row of run?.rows || []) {
    for (const key of Object.keys({ ...(row.extra || {}), ...(row.computed || {}) })) {
      if (seen.has(key) || isGoogleIdentityKey(key)) continue;
      seen.add(key);
      keys.push(key);
      headers.push(key.replace(/^custom_/, ""));
    }
  }
  return buildGoogleSheetColumns(headers, keys);
}

export function parseGoogleGrid(params: {
  headers: string[];
  keyRow?: string[];
  rows: GoogleCell[][];
  periodKey: string;
  headerBg?: string[];
  rowBg?: string[];
  netHeader?: string;
}): {
  rows: GooglePayrollRow[];
  missingRequiredColumns: string[];
  formulaErrors: string[];
  columns: GoogleSheetColumn[];
} {
  const keys = mapHeadersToKeys(params.headers, params.keyRow, { netHeader: params.netHeader });
  const columns = buildGoogleSheetColumns(params.headers, keys, params.headerBg);
  const missingRequiredColumns = requiredGoogleColumnKeys().filter((key) => !keys.includes(key));
  const formulaErrors: string[] = [];
  const rows = params.rows.map((line, index) => {
    const mapped: Record<string, string> = {};
    const formulas: Record<string, string> = {};
    const computed: Record<string, string> = {};
    line.forEach((cell, x) => {
      const key = keys[x];
      if (!key) return;
      const formula = String(cell.formula || (isCellFormula(cell.input) ? cell.input : "") || "");
      const effective = String(cell.effective ?? cell.input ?? "");
      if (formula) formulas[key] = formula.startsWith("=") ? formula : `=${formula}`;
      computed[key] = effective;
      if (isFormulaError(effective)) formulaErrors.push(`R${GOOGLE_DATA_START_ROW + index}:${key}=${effective}`);
      mapped[key] = isGoogleComputedKey(key) ? effective : formula && !isGoogleIdentityKey(key) ? effective : cell.input || effective;
    });
    const employeeId = mapped.employee_id || "";
    const payrollRowId = mapped.payroll_row_id || "";
    const name = mapped.name || "";
    const code = mapped.code || "";
    if (!String(code || name).trim()) return null;
    if (/^(الاجمالي|اجمالي|المجموع|total)$/i.test(String(name).replace(/\s+/g, ""))) return null;
    const raw = {
      id: employeeId || code || payrollRowId || `unlinked_${index}`,
      name: mapped.name || "",
      code: mapped.code || "",
      baseSalary: mapped.baseSalary || "0",
      incentives: mapped.incentiveFixed || "0",
      deductions: mapped.withdrawals || "0",
      extraIncentive: "0",
      extraDeduction: "0",
      tax: mapped.monthlyIncomeTax || "0",
      insurance: mapped.insuranceAmount || "0",
      net: mapped.net || "0",
      jobTitle: mapped.jobTitle || "",
      allowance1: mapped.allowance1 || "0",
      incentiveFixed: mapped.incentiveFixed || "0",
      bonuses: mapped.bonuses || "0",
      grants: mapped.grants || "0",
      overtimePay: mapped.overtimePay || "0",
      withdrawals: mapped.withdrawals || "0",
      debtRepayment: mapped.debtRepayment || "0",
      companyInsurance: mapped.companyInsurance || "0",
      penaltyDays: mapped.penaltyDays || "0",
      absenceDelayDays: mapped.absenceDelayDays || "0",
      insuranceAmount: mapped.insuranceAmount || "",
      monthlyIncomeTax: mapped.monthlyIncomeTax || "0",
      periodKey: params.periodKey,
      extra: Object.fromEntries(
        Object.entries(formulas).map(([key, formula]) => [formulaExtraKey(key), formula]),
      ),
    };
    const recomputed = recomputeNet(raw, params.periodKey);
    const rowColor = params.rowBg?.[index] || "";
    return {
      ...recomputed,
      ...mapped,
      employeeId: employeeId || code,
      payrollRowId,
      paymentStatus: googlePaymentLabel(mapped.payment_status),
      paidAmount: mapped.paid_amount || "0",
      remainingAmount: mapped.remaining_amount || recomputed.net,
      formulas,
      computed,
      sheetRow: GOOGLE_DATA_START_ROW + index,
      sheetLinked: Boolean(employeeId),
      rowColor: rowColor || undefined,
      isRed: isRedSheetColor(rowColor),
    } as GooglePayrollRow;
  }).filter((row): row is GooglePayrollRow => Boolean(row));
  return { rows, missingRequiredColumns, formulaErrors, columns };
}

export function googleRangeForSheet(tab: string, rows: number, cols: number) {
  return `'${tab}'!A1:${colLetter(Math.max(cols - 1, 0))}${Math.max(rows, 2)}`;
}

export function colLetter(index: number): string {
  let n = index + 1;
  let out = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

function excelGoogleCell(cell?: XLSX.CellObject): GoogleCell {
  if (!cell) return { input: "" };
  const formula =
    typeof cell.f === "string" && cell.f.trim()
      ? cell.f.trim().startsWith("=")
        ? cell.f.trim()
        : `=${cell.f.trim()}`
      : "";
  let effective = "";
  if (cell.w != null && String(cell.w).trim() && String(cell.w) !== "-") effective = String(cell.w).trim();
  else if (cell.v != null && cell.v !== "") effective = String(cell.v);
  return { input: formula || effective, formula: formula || undefined, effective };
}

function sheetRowCells(sheet: XLSX.WorkSheet, r: number, c0: number, c1: number): GoogleCell[] {
  const row: GoogleCell[] = [];
  for (let c = c0; c <= c1; c += 1) row.push(excelGoogleCell(sheet[XLSX.utils.encode_cell({ r, c })]));
  return row;
}

function looksLikeGoogleKeyRow(cells: string[]): boolean {
  const keys = new Set(cells.map((c) => String(c || "").trim()));
  return keys.has("code") && (keys.has("baseSalary") || keys.has("name") || keys.has("employee_id"));
}

function googleRowsFromPayrollImport(periodKey: string, payrollRows: Array<Record<string, unknown>>): GooglePayrollRow[] {
  const columns = googlePayrollColumns();
  const fake = payrollRows.map((row) =>
    columns.map((col) => {
      const value = String(row[col.key] ?? "");
      return { input: value, effective: value };
    }),
  );
  return parseGoogleGrid({
    headers: columns.map((c) => c.label),
    keyRow: columns.map((c) => c.key),
    rows: fake,
    periodKey,
  }).rows;
}

export function parseGooglePayrollXlsx(
  buffer: ArrayBuffer | Uint8Array,
  periodKey: string,
): { rows: GooglePayrollRow[]; missingRequiredColumns: string[]; formulaErrors: string[] } {
  const data = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const wb = XLSX.read(data, { type: "array", cellFormula: true, cellDates: true });
  const preferred = wb.Sheets[GOOGLE_PAYROLL_SHEET_NAME] || wb.Sheets[wb.SheetNames[0]];
  if (preferred?.["!ref"]) {
    const range = XLSX.utils.decode_range(preferred["!ref"]);
    const headerCells = sheetRowCells(preferred, range.s.r, range.s.c, range.e.c);
    const keyCells = sheetRowCells(preferred, range.s.r + 1, range.s.c, range.e.c);
    const headers = headerCells.map((c) => c.effective || c.input);
    const keyRow = keyCells.map((c) => c.effective || c.input);
    if (looksLikeGoogleKeyRow(keyRow)) {
      const rows: GoogleCell[][] = [];
      for (let r = range.s.r + 2; r <= range.e.r; r += 1) {
        const line = sheetRowCells(preferred, r, range.s.c, range.e.c);
        if (line.every((c) => !String(c.input || c.effective || "").trim())) continue;
        rows.push(line);
      }
      return parseGoogleGrid({ headers, keyRow, rows, periodKey });
    }
  }
  const aoa = parsePayrollXlsx(buffer);
  const merged = mergeImportedPayrollSheet([], defaultPayrollSheetColumns(), aoa, "replace");
  return {
    rows: googleRowsFromPayrollImport(periodKey, merged.rows as Array<Record<string, unknown>>),
    missingRequiredColumns: [],
    formulaErrors: [],
  };
}
