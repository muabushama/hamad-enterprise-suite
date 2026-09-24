import { markSystemDataActive } from "@/lib/systemDataBackup";
import {
  DEFAULT_SALARY_COLUMN_LABELS,
  loadSalaryColumnLabels,
  SALARY_COMPUTED_FIELDS,
  SALARY_EDITABLE_FIELDS,
  saveSalaryColumnLabel,
} from "@/lib/payrollColumnLabels";
import type { PayrollStoredRow } from "@/lib/payrollStorage";

export const PAYROLL_SHEET_LAYOUT_KEY = "erp_payroll_sheet_layout_v1";

export type PayrollSheetColumn = {
  key: string;
  label: string;
  computed?: boolean;
  custom?: boolean;
  hidden?: boolean;
};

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
const TEXT_KEYS = new Set(["code", "name", "jobTitle"]);

export const FORMULA_EXTRA_PREFIX = "__f_";
export const VALUE_OVERRIDE_PREFIX = "__v_";

export function formulaExtraKey(colKey: string): string {
  return `${FORMULA_EXTRA_PREFIX}${colKey}`;
}

export function valueOverrideKey(colKey: string): string {
  return `${VALUE_OVERRIDE_PREFIX}${colKey}`;
}

const PROTECTED_ROW_KEYS = new Set(["id", "extra", "isDemo", "periodKey"]);

/** يثبت القيم اللي المستخدم عدّلها يدوي في الأعمدة المحسوبة */
export function applyPayrollValueOverrides(row: PayrollStoredRow): PayrollStoredRow {
  const extra = row.extra;
  if (!extra) return row;
  let next = row;
  for (const [key, value] of Object.entries(extra)) {
    if (!key.startsWith(VALUE_OVERRIDE_PREFIX) || value == null || value === "") continue;
    const field = key.slice(VALUE_OVERRIDE_PREFIX.length);
    if (!field || PROTECTED_ROW_KEYS.has(field)) continue;
    if (next === row) next = { ...row };
    (next as Record<string, unknown>)[field] = value;
  }
  return next;
}

export function isCellFormula(value: string): boolean {
  return String(value || "").trim().startsWith("=");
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

export function excelCellRef(columns: PayrollSheetColumn[], key: string, row1: number): string {
  const visible = columns.filter((c) => !c.hidden);
  const index = visible.findIndex((c) => c.key === key);
  if (index < 0) return "0";
  return `${excelColumnLetter(index)}${row1}`;
}

/** صيغة إكسل حسب ترتيب الأعمدة الحالي — الصف 1-based مثل الشيت */
export function statutoryFormulaFor(key: string, columns: PayrollSheetColumn[], row1: number): string | null {
  const r = (k: string) => excelCellRef(columns, k, row1);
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
    const raw = localStorage.getItem(PAYROLL_SHEET_LAYOUT_KEY);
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
  localStorage.setItem(PAYROLL_SHEET_LAYOUT_KEY, JSON.stringify(columns));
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

export function payrollCellValue(row: PayrollStoredRow, col: PayrollSheetColumn, columns?: PayrollSheetColumn[], rowIndex0?: number): string {
  const storedFormula = row.extra?.[formulaExtraKey(col.key)];
  if (isCellFormula(storedFormula || "")) return storedFormula as string;
  const override = row.extra?.[valueOverrideKey(col.key)];
  if (override != null && override !== "") return String(override);
  if (col.custom) {
    const extra = row.extra?.[col.key];
    if (extra != null && extra !== "") return String(extra);
  }
  if (col.computed && columns && rowIndex0 != null) {
    return statutoryFormulaFor(col.key, columns, rowIndex0 + 1) || engineCellValue(row, col);
  }
  return engineCellValue(row, col);
}

function engineCellValue(row: PayrollStoredRow, col: PayrollSheetColumn): string {
  if (col.custom) return String(row.extra?.[col.key] ?? "");
  if (col.key === "insuranceAmount") return String(row.insuranceAmount ?? row.employeeSiShare ?? "");
  const value = row[col.key as keyof PayrollStoredRow];
  if (value == null || typeof value === "object") return "";
  return String(value);
}

export function payrollPatchFromCell(
  row: PayrollStoredRow,
  col: PayrollSheetColumn,
  value: string,
): Partial<PayrollStoredRow> | null {
  const text = String(value ?? "");
  const extra = { ...(row.extra || {}) };
  if (isCellFormula(text)) {
    extra[formulaExtraKey(col.key)] = text;
    delete extra[valueOverrideKey(col.key)];
    if (col.custom) extra[col.key] = text;
    return { extra };
  }
  delete extra[formulaExtraKey(col.key)];
  if (col.custom) {
    extra[col.key] = text;
    delete extra[valueOverrideKey(col.key)];
    return { extra };
  }
  if (col.computed) {
    if (!text.trim()) {
      delete extra[valueOverrideKey(col.key)];
      return { extra };
    }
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

export function renamePayrollSheetColumn(columns: PayrollSheetColumn[], key: string, label: string): PayrollSheetColumn[] {
  const nextLabel = label.trim() || key;
  if (isPayrollCoreKey(key)) saveSalaryColumnLabel(key, nextLabel);
  return columns.map((c) => (c.key === key ? { ...c, label: nextLabel } : c));
}
