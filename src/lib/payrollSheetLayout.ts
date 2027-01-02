import { markSystemDataActive } from "@/lib/systemDataBackup";
import { fmtSheetNumber, n as parseNum } from "@/lib/islamPayrollEngine";
import {
  DEFAULT_SALARY_COLUMN_LABELS,
  loadSalaryColumnLabels,
  SALARY_COMPUTED_FIELDS,
  SALARY_EDITABLE_FIELDS,
  saveSalaryColumnLabel,
} from "@/lib/payrollColumnLabels";
import type { PayrollStoredRow } from "@/lib/payrollStorage";
import { readBusinessRaw, writeBusinessRaw } from "@/lib/erpStore";

export const PAYROLL_SHEET_LAYOUT_KEY = "erp_payroll_sheet_layout_v1";

export type PayrollSheetColumn = {
  key: string;
  label: string;
  computed?: boolean;
  custom?: boolean;
  hidden?: boolean;
  /** معادلة العمود بأسماء المفاتيح: baseSalary|+|incentiveFixed|-|withdrawals */
  columnFormula?: string;
};

export type ColumnFormulaToken =
  | { kind: "col"; key: string }
  | { kind: "op"; op: "+" | "-" | "*" | "/" }
  | { kind: "num"; value: string };

export const PAYROLL_CORE_COLUMN_KEYS = [
  "code",
  "name",
  "jobTitle",
  "insuredSalary",
  "baseSalary",
  "allowance1",
  "incentiveFixed",
  "bonuses",
  "grants",
  "overtimePay",
  "totalExtra",
  "totalSalaryAllowances",
  "workRelated",
  "withdrawals",
  "debtRepayment",
  "companyInsurance",
  "martyrsWage",
  "penaltyDays",
  "absenceDelayDays",
  "totalPenaltyAbsence",
  "branchPenalty1",
  "branchPenalty2",
  "totalDeductedPlusExtra",
  "net",
  "monthlyPersonalExemption",
  "insuranceAmount",
  "monthlyTaxableBase",
  "annualTaxableBase",
  "annualTax",
  "monthlyIncomeTax",
  "paidTax",
  "taxDifference",
] as const;

const COMPUTED = new Set<string>(SALARY_COMPUTED_FIELDS);
/** مفاتيح نصية — تحويلها لأرقام كان بيحرّف الأكواد زي EMP-642748 إلى -642748 */
const TEXT_KEYS = new Set([
  "code",
  "name",
  "jobTitle",
  "id",
  "employeeId",
  "payrollRowId",
  "employee_id",
  "payroll_row_id",
  "paymentStatus",
  "payment_status",
  "overrideReason",
  "otherNotes",
  "periodKey",
  "rowHash",
]);

export const FORMULA_EXTRA_PREFIX = "__f_";
export const VALUE_OVERRIDE_PREFIX = "__v_";

export function formulaExtraKey(colKey: string): string {
  return `${FORMULA_EXTRA_PREFIX}${colKey}`;
}

export function valueOverrideKey(colKey: string): string {
  return `${VALUE_OVERRIDE_PREFIX}${colKey}`;
}

const PROTECTED_ROW_KEYS = new Set(["id", "extra", "isDemo", "periodKey"]);

function sanitizeRowNumbers(row: PayrollStoredRow): PayrollStoredRow {
  let next = row;
  for (const [key, value] of Object.entries(row)) {
    if (key === "extra" || PROTECTED_ROW_KEYS.has(key) || isPayrollTextKey(key) || typeof value !== "string") continue;
    const cleaned = sanitizePayrollCellText(value, true);
    if (cleaned === value) continue;
    if (next === row) next = { ...row };
    (next as Record<string, unknown>)[key] = cleaned;
  }
  if (row.extra) {
    let extraChanged = false;
    const cleanedExtra: Record<string, unknown> = { ...row.extra };
    for (const [key, value] of Object.entries(row.extra)) {
      if (typeof value !== "string" || isCellFormula(value)) continue;
      if (!INVALID_SHEET_NUMBER.test(value.trim())) continue;
      cleanedExtra[key] = "0";
      extraChanged = true;
    }
    if (extraChanged) {
      if (next === row) next = { ...row };
      next.extra = cleanedExtra as PayrollStoredRow["extra"];
    }
  }
  return next;
}

let overrideColsCache: PayrollSheetColumn[] | null = null;
let overrideColsAt = 0;

function columnsForOverrides(): PayrollSheetColumn[] {
  if (!overrideColsCache || Date.now() - overrideColsAt > 1500) {
    overrideColsCache = visiblePayrollSheetColumns();
    overrideColsAt = Date.now();
  }
  return overrideColsCache;
}

/** يثبت القيم اللي المستخدم عدّلها يدوي في الأعمدة المحسوبة */
export function applyPayrollValueOverrides(row: PayrollStoredRow): PayrollStoredRow {
  const extra = row.extra;
  if (!extra) return sanitizeRowNumbers(row);
  let next = row;
  for (const [key, value] of Object.entries(extra)) {
    if (!key.startsWith(VALUE_OVERRIDE_PREFIX) || value == null || value === "") continue;
    const field = key.slice(VALUE_OVERRIDE_PREFIX.length);
    if (!field || PROTECTED_ROW_KEYS.has(field)) continue;
    if (next === row) next = { ...row };
    (next as Record<string, unknown>)[field] = value;
  }
  const columns = columnsForOverrides();
  for (const [key, value] of Object.entries(extra)) {
    if (!key.startsWith(FORMULA_EXTRA_PREFIX) || !isCellFormula(String(value || ""))) continue;
    const field = key.slice(FORMULA_EXTRA_PREFIX.length);
    if (!field || PROTECTED_ROW_KEYS.has(field)) continue;
    const computed = evalExcelFormulaOnRow(String(value), next, columns);
    if (computed == null) continue;
    if (next === row) next = { ...row };
    (next as Record<string, unknown>)[field] = computed;
  }
  return sanitizeRowNumbers(next);
}

export function isCellFormula(value: string): boolean {
  return String(value || "").trim().startsWith("=");
}

const INVALID_SHEET_NUMBER = /^(nan|-?infinity|ليس رقمًا|∞)$/i;

/** يمنع ظهور NaN في الشيت ويحوّل الأرقام العربية لصيغة المعادلات تفهمها */
export function sanitizePayrollCellText(value: unknown, numeric = false): string {
  const text = String(value ?? "").trim();
  if (!text) return numeric ? "0" : "";
  if (INVALID_SHEET_NUMBER.test(text)) return "0";
  if (isCellFormula(text)) return text;
  if (!numeric) return text;
  if (!/[0-9٠-٩۰-۹]/.test(text)) return text;
  const num = parseNum(text);
  return Number.isFinite(num) ? fmtSheetNumber(num) : "0";
}

/**
 * يعدّل مراجع الخلايا فقط — يتخطّى أسماء الدوال زي LOG10 والنصوص بين علامات التنصيص،
 * وإلا السحب للأسفل كان يحوّل LOG10 إلى LOG11.
 */
function mapCellRefs(
  formula: string,
  fn: (ref: { absCol: string; col: string; absRow: string; row: string }) => string,
): string {
  const text = String(formula || "");
  let inQuote = false;
  let out = "";
  const re = /(\$?)([A-Za-z]+)(\$?)(\d+)/g;
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = re.exec(text))) {
    const before = text.slice(last, match.index);
    for (const ch of before) if (ch === '"') inQuote = !inQuote;
    out += before;
    last = match.index + match[0].length;
    const prevChar = match.index > 0 ? text[match.index - 1] : "";
    const nextChar = text[last] || "";
    const isRef =
      !inQuote &&
      !/[A-Za-z0-9_$!.]/.test(prevChar) &&
      nextChar !== "(" &&
      !/[A-Za-z_]/.test(nextChar);
    out += isRef
      ? fn({ absCol: match[1], col: match[2], absRow: match[3], row: match[4] })
      : match[0];
  }
  return out + text.slice(last);
}

/** يحرّك أرقام الصفوف في معادلة إكسل نسبياً (مثل السحب للأسفل) — يحترم $A$1 */
export function shiftExcelFormulaRows(formula: string, fromRow1: number, toRow1: number): string {
  const text = String(formula || "").trim();
  if (!text.startsWith("=")) return text;
  const delta = toRow1 - fromRow1;
  if (!delta) return text;
  return mapCellRefs(text, ({ absCol, col, absRow, row }) => {
    if (absRow === "$") return `${absCol}${col}${absRow}${row}`;
    return `${absCol}${col}${absRow}${Math.max(1, Number(row) + delta)}`;
  });
}

/** حرف عمود إكسل: 0→A ، 26→AA */
export function excelColumnLetter(index: number): string {
  let n = index + 1;
  let out = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out || "A";
}

/** فهرس عمود إكسل: A→0 ، AA→26 */
export function excelColumnIndex(letter: string): number {
  const s = String(letter || "").replace(/\$/g, "").toUpperCase();
  let n = 0;
  for (let i = 0; i < s.length; i += 1) {
    const code = s.charCodeAt(i);
    if (code < 65 || code > 90) return -1;
    n = n * 26 + (code - 64);
  }
  return n - 1;
}

/** يحرّك حروف الأعمدة نسبياً (مثل السحب لليمين) — يحترم $A1 */
export function shiftExcelFormulaCols(formula: string, fromCol0: number, toCol0: number): string {
  const text = String(formula || "").trim();
  if (!text.startsWith("=")) return text;
  const delta = toCol0 - fromCol0;
  if (!delta) return text;
  return mapCellRefs(text, ({ absCol, col, absRow, row }) => {
    const same = `${absCol}${col}${absRow}${row}`;
    if (absCol === "$") return same;
    const next = excelColumnIndex(col) + delta;
    if (next < 0) return same;
    return `${absCol}${excelColumnLetter(next)}${absRow}${row}`;
  });
}

export type FormulaApplyScope = "cell" | "column" | "row";
export type FormulaOperator = "+" | "-" | "*" | "/" | "%";

/** يفك الخلايا الملزّقة غلط زي AJ1AY1 → AJ1+AY1 */
export function repairStuckCellRefs(formula: string): string {
  return String(formula || "").replace(/(\$?[A-Za-z]+\$?\d+)(?=\$?[A-Za-z]+\$?\d+)/g, "$1+");
}

/** يبدّل النصوص بين علامات التنصيص حتى لا تُفهم كمراجع خلايا */
function maskQuoted(body: string): string {
  return body.replace(/"[^"]*"/g, (match) => `"${"_".repeat(Math.max(0, match.length - 2))}"`);
}

export function isValidExcelFormula(formula: string): boolean {
  const text = repairStuckCellRefs(String(formula || "").trim());
  if (!text.startsWith("=") || text === "=") return false;
  const body = maskQuoted(text.slice(1));
  let depth = 0;
  let quotes = 0;
  for (const ch of body) {
    if (ch === '"') quotes += 1;
    if (quotes % 2 === 1) continue;
    if (ch === "(") depth += 1;
    else if (ch === ")") {
      depth -= 1;
      if (depth < 0) return false;
    }
  }
  if (depth !== 0 || quotes % 2 === 1) return false;
  if (/[+\-*/^(,:&]$/.test(body.trim())) return false;
  const refless = body.replace(/\$?[A-Za-z]+\$?\d+/g, "#");
  if (/##/.test(refless)) return false;
  if (!/#/.test(refless) && !/\d/.test(refless)) return false;
  return true;
}

/** دوال إكسل الجاهزة اللي المحرك بيفهمها */
export const PAYROLL_FORMULA_FUNCTIONS = [
  { name: "SUM", label: "SUM مجموع", template: "SUM(" },
  { name: "AVERAGE", label: "AVERAGE متوسط", template: "AVERAGE(" },
  { name: "ROUND", label: "ROUND تقريب", template: "ROUND(" },
  { name: "MIN", label: "MIN أصغر", template: "MIN(" },
  { name: "MAX", label: "MAX أكبر", template: "MAX(" },
  { name: "IF", label: "IF شرط", template: "IF(" },
] as const;

/** يضيف اسم دالة أو رمز حر في مكان المؤشر — زي ما بتكتب في إكسل */
export function appendFormulaToken(formula: string, token: string): string {
  const cur = String(formula || "").trim();
  const base = !cur ? "=" : cur.startsWith("=") ? cur : `=${cur}`;
  return `${base}${token}`;
}

export function formulaReferencesCoords(formula: string, x: number, y: number): boolean {
  const row1 = y + 1;
  const text = maskQuoted(String(formula || ""));
  const rangeRe = /\$?([A-Za-z]+)\$?(\d+)\s*:\s*\$?([A-Za-z]+)\$?(\d+)/g;
  let match: RegExpExecArray | null;
  while ((match = rangeRe.exec(text))) {
    const x1 = Math.min(excelColumnIndex(match[1]), excelColumnIndex(match[3]));
    const x2 = Math.max(excelColumnIndex(match[1]), excelColumnIndex(match[3]));
    const y1 = Math.min(Number(match[2]), Number(match[4]));
    const y2 = Math.max(Number(match[2]), Number(match[4]));
    if (x >= x1 && x <= x2 && row1 >= y1 && row1 <= y2) return true;
  }
  const wantCol = excelColumnLetter(x).toUpperCase();
  const singleRe = /\$?([A-Za-z]+)\$?(\d+)/g;
  while ((match = singleRe.exec(text))) {
    if (match[1].toUpperCase() === wantCol && Number(match[2]) === row1) return true;
  }
  return false;
}

/** يضيف عنوان خلية من غير ما يلزّق عنوانين في بعض */
const REF_OR_RANGE_SRC = "\\$?[A-Za-z]+\\$?\\d+(?::\\$?[A-Za-z]+\\$?\\d+)?";

/** يضيف خلية أو نطاق، ويستبدل آخر مرجع لو المستخدم بيسحب التحديد */
export function appendFormulaAddress(formula: string, addr: string): string {
  const ref = String(addr || "").trim().toUpperCase();
  if (!ref || !new RegExp(`^${REF_OR_RANGE_SRC}$`).test(ref)) return formula;
  const cur = String(formula || "").trim();
  if (!cur || cur === "=") return `=${ref}`;
  const base = cur.startsWith("=") ? cur : `=${cur}`;
  if (/[+\-*/(,:^&]$/.test(base)) return `${base}${ref}`;
  const replaced = base.replace(new RegExp(`(${REF_OR_RANGE_SRC})%?$`), ref);
  if (replaced !== base) return replaced;
  return base;
}

/** العملية تتكتب من الزر فقط */
export function appendFormulaOperator(formula: string, op: FormulaOperator): string {
  const cur = String(formula || "").trim();
  const base = !cur || cur === "=" ? "=" : cur.startsWith("=") ? cur : `=${cur}`;
  if (op === "%") {
    if (base === "=") return "=";
    if (base.endsWith("%")) return base;
    if (/[+\-*/(,]$/.test(base)) return base;
    return `${base}%`;
  }
  if (base === "=") return op === "-" ? "=-" : "=";
  if (/[+\-*/]$/.test(base)) return `${base.slice(0, -1)}${op}`;
  return `${base}${op}`;
}

/** إحداثيات خلية الشيت من عنصر الدوس — data-x/data-y أو موقع الـ td */
export function cellCoordsFromEventTarget(target: EventTarget | null): { x: number; y: number } | null {
  const node = target instanceof Element ? target : (target as Node | null)?.parentElement ?? null;
  const td = node?.closest?.("td");
  if (!td) return null;
  const tr = td.parentElement;
  if (!tr || tr.parentElement?.tagName.toLowerCase() !== "tbody") return null;
  const xAttr = td.getAttribute("data-x");
  const yAttr = td.getAttribute("data-y");
  if (xAttr != null && yAttr != null && xAttr !== "" && yAttr !== "") {
    const x = Number(xAttr);
    const y = Number(yAttr);
    if (Number.isFinite(x) && Number.isFinite(y) && x >= 0 && y >= 0) return { x, y };
  }
  const x = td.cellIndex - 1;
  const y = (tr as HTMLTableRowElement).sectionRowIndex;
  if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0) return null;
  return { x, y };
}

/** نطاق إكسل من خليتين — زي ما تسحب المؤشر في إكسل */
export function excelRangeRef(a: { x: number; y: number }, b: { x: number; y: number }): string {
  const x1 = Math.min(a.x, b.x);
  const x2 = Math.max(a.x, b.x);
  const y1 = Math.min(a.y, b.y);
  const y2 = Math.max(a.y, b.y);
  const start = `${excelColumnLetter(x1)}${y1 + 1}`;
  if (x1 === x2 && y1 === y2) return start;
  return `${start}:${excelColumnLetter(x2)}${y2 + 1}`;
}

export function formulaForApplyScope(
  formula: string,
  from: { x: number; y: number },
  to: { x: number; y: number },
  scope: FormulaApplyScope,
): string {
  if (scope === "column") return shiftExcelFormulaRows(formula, from.y + 1, to.y + 1);
  if (scope === "row") return shiftExcelFormulaCols(formula, from.x, to.x);
  return formula;
}

export function excelCellRef(
  columns: PayrollSheetColumn[],
  key: string,
  row1: number,
  includeHidden = false,
): string {
  const pool = includeHidden ? columns : columns.filter((c) => !c.hidden);
  const index = pool.findIndex((c) => c.key === key);
  if (index < 0) return "0";
  return `${excelColumnLetter(index)}${row1}`;
}

/**
 * شيت Google بـ locale عربي بيعتبر "12187.48" نص مش رقم، فـ DIVIDE يطلع #VALUE!.
 * نحاول الرقم كما هو، ثم النقطة→فاصلة، ثم الفاصلة→نقطة.
 */
export function excelCoerceNumber(ref: string): string {
  if (!ref || ref === "0") return "0";
  return `IFERROR(${ref}*1,IFERROR(1*SUBSTITUTE(SUBSTITUTE(TRIM(${ref}&"")," ",""),".",","),IFERROR(1*SUBSTITUTE(SUBSTITUTE(TRIM(${ref}&"")," ",""),",","."),0)))`;
}

/**
 * صيغة إكسل حسب ترتيب الأعمدة الحالي — الصف 1-based مثل الشيت.
 * `includeHidden` مهم لشيت Google لأن أعمدة الربط المخفية بتشغل حروف فعلية فيه.
 */
export function statutoryFormulaFor(
  key: string,
  columns: PayrollSheetColumn[],
  row1: number,
  includeHidden = false,
  coerceTextNumbers = false,
): string | null {
  const r = (k: string) => {
    const ref = excelCellRef(columns, k, row1, includeHidden);
    return coerceTextNumbers ? excelCoerceNumber(ref) : ref;
  };
  switch (key) {
    case "totalExtra":
      return `=${r("allowance1")}+${r("incentiveFixed")}+${r("bonuses")}+${r("grants")}+${r("overtimePay")}`;
    case "totalSalaryAllowances":
      return `=${r("baseSalary")}+${r("totalExtra")}`;
    case "martyrsWage":
      return `=${r("totalSalaryAllowances")}*5/10000`;
    case "totalPenaltyAbsence":
      return `=(${r("totalSalaryAllowances")}/26)*(${r("penaltyDays")}+${r("absenceDelayDays")})`;
    case "totalDeductedPlusExtra":
      return `=${r("withdrawals")}+${r("debtRepayment")}+${r("totalPenaltyAbsence")}+${r("branchPenalty1")}+${r("branchPenalty2")}-${r("workRelated")}`;
    case "net":
      return `=${r("totalSalaryAllowances")}-${r("totalDeductedPlusExtra")}`;
    case "monthlyPersonalExemption":
      return "=20000/12";
    case "monthlyTaxableBase":
      return `=${r("totalSalaryAllowances")}-${r("monthlyPersonalExemption")}-${r("insuranceAmount")}`;
    case "annualTaxableBase":
      return `=${r("monthlyTaxableBase")}*12`;
    case "monthlyIncomeTax":
      return `=${r("annualTax")}/12`;
    case "taxDifference":
      return `=${r("monthlyIncomeTax")}-${r("paidTax")}`;
    default:
      return null;
  }
}

/** صيغ إكسل افتراضية مطابقة للمحرك — تُولَّد من ترتيب الأعمدة */
export const PAYROLL_STATUTORY_FORMULAS: Record<string, string> = {
  totalExtra: "بدلات+حافز+مكافآت",
  totalSalaryAllowances: "أساسي+إجمالي الإضافي",
  martyrsWage: "المستحق×5/10000",
  totalPenaltyAbsence: "(المستحق/26)×(جزاء+غياب)",
  totalDeductedPlusExtra: "مسحوبات+مديونية+جزاء−إضافي باسم العامل",
  net: "المستحق−المستقطع",
  monthlyPersonalExemption: "20000/12",
  monthlyTaxableBase: "المستحق−إعفاء−تأمين",
  annualTaxableBase: "وعاء الفترة×12",
  monthlyIncomeTax: "ضريبة السنة/12",
  taxDifference: "ضريبة الفترة−المسددة",
};

export function defaultPayrollSheetColumns(): PayrollSheetColumn[] {
  const labels = loadSalaryColumnLabels();
  return PAYROLL_CORE_COLUMN_KEYS.map((key) => ({
    key,
    label: labels[key] || DEFAULT_SALARY_COLUMN_LABELS[key] || key,
    computed: COMPUTED.has(key),
  }));
}

export function loadPayrollSheetLayout(): PayrollSheetColumn[] {
  try {
    const raw = readBusinessRaw(PAYROLL_SHEET_LAYOUT_KEY);
    if (!raw) return defaultPayrollSheetColumns();
    const parsed = JSON.parse(raw) as PayrollSheetColumn[];
    if (!Array.isArray(parsed) || !parsed.length) return defaultPayrollSheetColumns();
    const byKey = new Map(parsed.map((c) => [c.key, c]));
    const merged = parsed.filter((c) => c.key);
    for (const col of defaultPayrollSheetColumns()) {
      if (!byKey.has(col.key)) merged.push(col);
    }
    return merged.map((c) => ({
      ...c,
      computed: c.custom ? false : COMPUTED.has(c.key),
      custom: Boolean(c.custom) || !isPayrollCoreKey(c.key),
    }));
  } catch {
    return defaultPayrollSheetColumns();
  }
}

export function savePayrollSheetLayout(columns: PayrollSheetColumn[]) {
  markSystemDataActive();
  void writeBusinessRaw(PAYROLL_SHEET_LAYOUT_KEY, JSON.stringify(columns));
}

export function visiblePayrollSheetColumns(columns = loadPayrollSheetLayout()): PayrollSheetColumn[] {
  return columns.filter((c) => !c.hidden);
}

export function isPayrollCoreKey(key: string): boolean {
  return (PAYROLL_CORE_COLUMN_KEYS as readonly string[]).includes(key);
}

export function isPayrollComputedKey(key: string): boolean {
  return COMPUTED.has(key);
}

export function isPayrollEditableKey(key: string): boolean {
  return (SALARY_EDITABLE_FIELDS as readonly string[]).includes(key);
}

export function isPayrollTextKey(key: string): boolean {
  return TEXT_KEYS.has(key);
}

export function newCustomColumnKey(): string {
  return `custom_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function hideOrRemovePayrollColumn(columns: PayrollSheetColumn[], key: string): PayrollSheetColumn[] {
  if (isPayrollCoreKey(key)) {
    return columns.map((c) => (c.key === key ? { ...c, hidden: true } : c));
  }
  return columns.filter((c) => c.key !== key);
}

export function unhidePayrollSheetColumns(columns: PayrollSheetColumn[]): PayrollSheetColumn[] {
  return columns.map((c) => ({ ...c, hidden: false }));
}

const FORMULA_OPS = new Set(["+", "-", "*", "/"]);

export function stringifyColumnFormula(tokens: ColumnFormulaToken[]): string {
  return tokens
    .map((token) => (token.kind === "col" ? token.key : token.kind === "op" ? token.op : token.value))
    .join("|");
}

export function parseColumnFormula(raw: string | undefined): ColumnFormulaToken[] {
  if (!raw?.trim()) return [];
  return raw
    .split("|")
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part): ColumnFormulaToken => {
      if (FORMULA_OPS.has(part)) return { kind: "op", op: part as "+" | "-" | "*" | "/" };
      if (/^-?\d+(\.\d+)?$/.test(part)) return { kind: "num", value: part };
      return { kind: "col", key: part };
    });
}

export function columnFormulaPreview(tokens: ColumnFormulaToken[], columns: PayrollSheetColumn[]): string {
  const opLabel: Record<string, string> = { "+": " + ", "-": " − ", "*": " × ", "/": " ÷ " };
  return tokens
    .map((token) => {
      if (token.kind === "op") return opLabel[token.op] || token.op;
      if (token.kind === "num") return token.value;
      return columns.find((col) => col.key === token.key)?.label || token.key;
    })
    .join("")
    .trim();
}

/** يحوّل معادلة أسماء الأعمدة إلى صيغة إكسل لنفس الصف */
export function columnFormulaToExcel(
  tokens: ColumnFormulaToken[],
  columns: PayrollSheetColumn[],
  row1: number,
): string | null {
  if (!tokens.length) return null;
  if (tokens[0]?.kind === "op" || tokens[tokens.length - 1]?.kind === "op") return null;
  let out = "=";
  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    const prev = tokens[i - 1];
    if (token.kind === "op") {
      if (!prev || prev.kind === "op") return null;
      out += token.op;
      continue;
    }
    if (prev && prev.kind !== "op") return null;
    if (token.kind === "num") {
      if (!/^-?\d+(\.\d+)?$/.test(token.value)) return null;
      out += token.value;
      continue;
    }
    const ref = excelCellRef(columns, token.key, row1);
    if (ref === "0") return null;
    out += ref;
  }
  return out;
}

export function withColumnFormula(columns: PayrollSheetColumn[], key: string, formula: string): PayrollSheetColumn[] {
  const next = formula.trim();
  return columns.map((col) => {
    if (col.key !== key) return col;
    if (!next) {
      const copy = { ...col };
      delete copy.columnFormula;
      return copy;
    }
    return { ...col, columnFormula: next };
  });
}

/** يقيّم =E2+F2 / =SUM(E2:H2) على صف الشيت — رقم الصف يُعامل كصف الموظف الحالي */
export function evalExcelFormulaOnRow(
  formula: string,
  row: PayrollStoredRow,
  columns: PayrollSheetColumn[],
): string | null {
  const text = repairStuckCellRefs(String(formula || "").trim());
  if (!isCellFormula(text)) return null;
  const colNum = (letter: string) => {
    const col = columns[excelColumnIndex(letter)];
    if (!col) return 0;
    const raw = columnFieldValue(row, col.key);
    if (isCellFormula(raw)) return 0;
    const n = parseNum(raw);
    return Number.isFinite(n) ? n : 0;
  };
  const sumSpan = (a: string, b: string) => {
    const x1 = Math.min(excelColumnIndex(a), excelColumnIndex(b));
    const x2 = Math.max(excelColumnIndex(a), excelColumnIndex(b));
    let sum = 0;
    for (let x = x1; x <= x2 && x >= 0; x += 1) {
      const col = columns[x];
      if (!col) continue;
      const raw = columnFieldValue(row, col.key);
      if (isCellFormula(raw)) continue;
      const n = parseNum(raw);
      if (Number.isFinite(n)) sum += n;
    }
    return sum;
  };
  let body = text.slice(1);
  body = body.replace(
    /\bSUM\(\s*\$?([A-Za-z]+)\$?\d+\s*:\s*\$?([A-Za-z]+)\$?\d+\s*\)/gi,
    (_m, a, b) => String(sumSpan(a, b)),
  );
  body = body.replace(/\bAVERAGE\(([^)]*)\)/gi, (_m, inner) => {
    const parts = String(inner)
      .split(",")
      .map((p) => parseNum(p.replace(/\$?[A-Za-z]+\$?\d+/g, (ref) => String(colNum(ref.replace(/\$|\d+/g, ""))))))
      .filter((n) => Number.isFinite(n));
    return String(parts.length ? parts.reduce((s, n) => s + n, 0) / parts.length : 0);
  });
  body = body.replace(/\bMIN\(([^)]*)\)/gi, (_m, inner) => {
    const parts = String(inner).match(/\$?[A-Za-z]+\$?\d+|-?\d+(?:\.\d+)?/g) || [];
    const nums = parts.map((p) => (/[A-Za-z]/.test(p) ? colNum(p.replace(/\$|\d+/g, "")) : Number(p)));
    return String(nums.length ? Math.min(...nums) : 0);
  });
  body = body.replace(/\bMAX\(([^)]*)\)/gi, (_m, inner) => {
    const parts = String(inner).match(/\$?[A-Za-z]+\$?\d+|-?\d+(?:\.\d+)?/g) || [];
    const nums = parts.map((p) => (/[A-Za-z]/.test(p) ? colNum(p.replace(/\$|\d+/g, "")) : Number(p)));
    return String(nums.length ? Math.max(...nums) : 0);
  });
  body = body.replace(/\bROUND\(([^,]+),\s*(-?\d+)\)/gi, (_m, expr, digits) => {
    const replaced = String(expr).replace(/\$?([A-Za-z]+)\$?\d+/g, (_r, letter) => String(colNum(letter)));
    const value = parseNum(replaced);
    const d = Number(digits) || 0;
    const f = 10 ** d;
    return String(Math.round(value * f) / f);
  });
  body = body.replace(/\$?([A-Za-z]+)\$?\d+/g, (_m, letter) => String(colNum(letter)));
  body = body.replace(/\bIF\(([^,]+),([^,]+),([^)]+)\)/gi, (_m, cond, a, b) => {
    const cmp = String(cond);
    let ok = parseNum(cond) !== 0;
    const rel = cmp.match(/(.+?)(>=|<=|<>|!=|>|<|=)(.+)/);
    if (rel) {
      const lv = parseNum(rel[1]);
      const rv = parseNum(rel[3]);
      if (rel[2] === ">") ok = lv > rv;
      else if (rel[2] === "<") ok = lv < rv;
      else if (rel[2] === ">=") ok = lv >= rv;
      else if (rel[2] === "<=") ok = lv <= rv;
      else if (rel[2] === "<>" || rel[2] === "!=") ok = lv !== rv;
      else ok = lv === rv;
    }
    return ok ? String(parseNum(a)) : String(parseNum(b));
  });
  const safe = body.replace(/\s+/g, "");
  if (!safe || /[^0-9+\-*/().,%]/.test(safe)) return null;
  try {
    const result = Function(`"use strict"; return (${safe.replace(/%/g, "/100")})`)();
    return Number.isFinite(Number(result)) ? fmtSheetNumber(Number(result)) : "0";
  } catch {
    return null;
  }
}

export function payrollCellDisplayValue(
  row: PayrollStoredRow,
  col: PayrollSheetColumn,
  columns?: PayrollSheetColumn[],
  rowIndex0?: number,
): string {
  const cols = columns || visiblePayrollSheetColumns();
  const storedFormula = row.extra?.[formulaExtraKey(col.key)];
  if (isCellFormula(storedFormula || "")) {
    return evalExcelFormulaOnRow(String(storedFormula), row, cols) ?? "0";
  }
  const raw = payrollCellValue(row, col, cols, rowIndex0);
  if (isCellFormula(raw)) return evalExcelFormulaOnRow(raw, row, cols) ?? "0";
  return raw;
}

export function payrollCellValue(row: PayrollStoredRow, col: PayrollSheetColumn, columns?: PayrollSheetColumn[], rowIndex0?: number): string {
  const numeric = !isPayrollTextKey(col.key);
  const storedFormula = row.extra?.[formulaExtraKey(col.key)];
  if (isCellFormula(storedFormula || "")) return storedFormula as string;
  if (col.columnFormula && columns) {
    const evaluated = evalColumnFormulaTokens(parseColumnFormula(col.columnFormula), row, columns);
    if (evaluated != null) return evaluated;
  }
  const override = row.extra?.[valueOverrideKey(col.key)];
  if (override != null && override !== "") return sanitizePayrollCellText(override, numeric);
  if (col.custom) {
    const extra = row.extra?.[col.key];
    if (extra != null && extra !== "") return sanitizePayrollCellText(extra, numeric);
    return numeric ? "0" : "";
  }
  return engineCellValue(row, col);
}

function columnFieldValue(row: PayrollStoredRow, key: string): string {
  if (key === "insuranceAmount") return String(row.insuranceAmount ?? row.employeeSiShare ?? "");
  const value = row[key as keyof PayrollStoredRow];
  if (value == null || typeof value === "object") return String(row.extra?.[key] ?? "");
  return String(value);
}

export function evalColumnFormulaTokens(
  tokens: ColumnFormulaToken[],
  row: PayrollStoredRow,
  columns: PayrollSheetColumn[],
): string | null {
  if (!tokens.length) return null;
  if (tokens[0]?.kind === "op" || tokens[tokens.length - 1]?.kind === "op") return null;
  let acc: number | null = null;
  let op: "+" | "-" | "*" | "/" | null = null;
  for (const token of tokens) {
    if (token.kind === "op") {
      op = token.op;
      continue;
    }
    const value =
      token.kind === "num" ? Number(token.value) : parseNum(columnFieldValue(row, token.key));
    const next = Number.isFinite(value) ? value : 0;
    if (acc == null) acc = next;
    else if (op === "+") acc += next;
    else if (op === "-") acc -= next;
    else if (op === "*") acc *= next;
    else if (op === "/") acc = next === 0 ? 0 : acc / next;
    else acc = next;
    op = null;
  }
  return acc == null || !Number.isFinite(acc) ? "0" : fmtSheetNumber(acc);
}

function engineCellValue(row: PayrollStoredRow, col: PayrollSheetColumn): string {
  const numeric = !isPayrollTextKey(col.key);
  if (col.custom) return sanitizePayrollCellText(row.extra?.[col.key], numeric);
  if (col.key === "insuranceAmount") {
    return sanitizePayrollCellText(row.insuranceAmount ?? row.employeeSiShare ?? "", numeric);
  }
  const value = row[col.key as keyof PayrollStoredRow];
  if (value == null || typeof value === "object") return numeric ? "0" : "";
  return sanitizePayrollCellText(value, numeric);
}

export function payrollPatchFromCell(
  row: PayrollStoredRow,
  col: PayrollSheetColumn,
  value: string,
): Partial<PayrollStoredRow> | null {
  const raw = String(value ?? "");
  const extra = { ...(row.extra || {}) };
  if (isCellFormula(raw.trim())) {
    extra[formulaExtraKey(col.key)] = raw.trim();
    delete extra[valueOverrideKey(col.key)];
    if (col.custom) extra[col.key] = raw.trim();
    return { extra };
  }
  if (col.computed && !raw.trim()) {
    delete extra[formulaExtraKey(col.key)];
    delete extra[valueOverrideKey(col.key)];
    return { extra };
  }
  const text = sanitizePayrollCellText(raw, !isPayrollTextKey(col.key));
  delete extra[formulaExtraKey(col.key)];
  if (col.custom) {
    extra[col.key] = text;
    delete extra[valueOverrideKey(col.key)];
    return { extra };
  }
  if (col.computed) {
    extra[valueOverrideKey(col.key)] = text;
    return { [col.key]: text, extra } as Partial<PayrollStoredRow>;
  }
  delete extra[valueOverrideKey(col.key)];
  const patch: Partial<PayrollStoredRow> = { [col.key]: text, extra } as Partial<PayrollStoredRow>;
  if (col.key === "allowance1") {
    patch.allowance2 = "0";
    patch.allowance3 = "0";
    patch.allowance4 = "0";
  }
  return patch;
}

/** يثبّت قيم الشبكة الحالية على الصفوف من غير ما يمسّ معادلات محفوظة */
export function mergeGridValuesIntoPayrollRows(
  rows: PayrollStoredRow[],
  columns: PayrollSheetColumn[],
  getCell: (x: number, y: number) => string,
): PayrollStoredRow[] {
  return rows.map((row, y) => {
    let next = { ...row, extra: { ...(row.extra || {}) } };
    let changed = false;
    columns.forEach((col, x) => {
      const entered = String(getCell(x, y) ?? "");
      const storedFormula = String(next.extra?.[formulaExtraKey(col.key)] || "");
      if (isCellFormula(storedFormula) && !isCellFormula(entered)) return;
      const shown = payrollCellDisplayValue(next, col, columns, y);
      if (entered === shown) return;
      const stored = payrollCellValue(next, col, columns, y);
      if (entered === stored) return;
      const patch = payrollPatchFromCell(next, col, entered);
      if (!patch) return;
      next = { ...next, ...patch, extra: { ...(next.extra || {}), ...(patch.extra || {}) } };
      changed = true;
    });
    return changed ? next : row;
  });
}

export function renamePayrollSheetColumn(columns: PayrollSheetColumn[], key: string, label: string): PayrollSheetColumn[] {
  const nextLabel = label.trim() || key;
  if (isPayrollCoreKey(key)) saveSalaryColumnLabel(key, nextLabel);
  return columns.map((c) => (c.key === key ? { ...c, label: nextLabel } : c));
}
