import { DEFAULT_SALARY_COLUMN_LABELS, SALARY_COMPUTED_FIELDS, SALARY_EDITABLE_FIELDS } from "@/lib/payrollColumnLabels";
import { PAYROLL_CORE_COLUMN_KEYS, statutoryFormulaFor, type PayrollSheetColumn } from "@/lib/payrollSheetLayout";

export const GOOGLE_PAYROLL_SHEET_NAME = "المرتبات";
export const GOOGLE_PAYROLL_TABS = ["المرتبات", "تفاصيل الحسابات", "الحضور", "ملخص المرتبات"] as const;
export const GOOGLE_HEADER_ROW = 1;
export const GOOGLE_KEY_ROW = 2;
export const GOOGLE_DATA_START_ROW = 3;

export const GOOGLE_IDENTITY_COLUMNS = [
  { key: "employee_id", label: "employee_id", hidden: true, protected: true },
  { key: "payroll_row_id", label: "payroll_row_id", hidden: true, protected: true },
] as const;

export const GOOGLE_PAYMENT_COLUMNS = [
  { key: "payment_status", label: "حالة الصرف", readOnly: true },
  { key: "paid_amount", label: "المدفوع", readOnly: true },
  { key: "remaining_amount", label: "المتبقي", readOnly: true },
] as const;

const COMPUTED = new Set<string>(SALARY_COMPUTED_FIELDS);
const EDITABLE = new Set<string>(SALARY_EDITABLE_FIELDS);
const IDENTITY = new Set(GOOGLE_IDENTITY_COLUMNS.map((c) => c.key));

export type GooglePayrollColumn = PayrollSheetColumn & {
  hidden?: boolean;
  protected?: boolean;
  readOnly?: boolean;
  identity?: boolean;
};

export function googlePayrollColumns(): GooglePayrollColumn[] {
  const identity: GooglePayrollColumn[] = GOOGLE_IDENTITY_COLUMNS.map((c) => ({
    key: c.key,
    label: c.label,
    hidden: true,
    protected: true,
    identity: true,
  }));
  const core: GooglePayrollColumn[] = PAYROLL_CORE_COLUMN_KEYS.map((key) => ({
    key,
    label: DEFAULT_SALARY_COLUMN_LABELS[key] || key,
    computed: COMPUTED.has(key),
    protected: COMPUTED.has(key),
    readOnly: COMPUTED.has(key) || key === "code" || key === "name",
  }));
  const payment: GooglePayrollColumn[] = GOOGLE_PAYMENT_COLUMNS.map((c) => ({
    key: c.key,
    label: c.label,
    readOnly: true,
    protected: true,
  }));
  return [...identity, ...core, ...payment];
}

export function googleVisibleColumns(columns = googlePayrollColumns()): GooglePayrollColumn[] {
  return columns.filter((c) => !c.hidden);
}

export function googleColumnIndex(key: string, columns = googlePayrollColumns()): number {
  return columns.findIndex((c) => c.key === key);
}

export function isGoogleIdentityKey(key: string) {
  return IDENTITY.has(key);
}

export function isGoogleComputedKey(key: string) {
  return COMPUTED.has(key);
}

export function isGoogleEditableKey(key: string) {
  return EDITABLE.has(key) && !IDENTITY.has(key) && key !== "code" && key !== "name";
}

export function requiredGoogleColumnKeys(): string[] {
  return ["employee_id", "payroll_row_id", "code", "baseSalary", "net"];
}

/** حروف أعمدة Google تحسب أعمدة الربط المخفية كمان، وإلا المعادلات تطلع مزاحة */
export function formulaForGoogleColumn(key: string, row1: number, columns = googlePayrollColumns()): string | null {
  return statutoryFormulaFor(key, columns, row1, true, true);
}

export function isStaleGoogleComputedFormula(key: string, row1: number, formula?: string): boolean {
  const value = String(formula || "").replace(/\s+/g, "");
  if (!value.startsWith("=")) return false;
  const current = String(formulaForGoogleColumn(key, row1, googlePayrollColumns()) || "").replace(/\s+/g, "");
  if (!current) return false;
  if (value === current) return false;
  const uncoerced = String(statutoryFormulaFor(key, googlePayrollColumns(), row1, true) || "").replace(/\s+/g, "");
  const legacy = String(legacyGoogleFormulaFor(key, row1) || "").replace(/\s+/g, "");
  return value === uncoerced || value === legacy || isLegacyGoogleFormula(key, row1, formula);
}

/** المعادلة المزاحة اللي كانت بتتكتب قبل الإصلاح — تستخدم للكشف والتصحيح */
export function legacyGoogleFormulaFor(key: string, row1: number, columns = googlePayrollColumns()): string | null {
  return statutoryFormulaFor(key, columns, row1, false);
}

export function isLegacyGoogleFormula(key: string, row1: number, formula?: string): boolean {
  const value = String(formula || "").replace(/\s+/g, "");
  if (!value) return false;
  const legacy = legacyGoogleFormulaFor(key, row1);
  const fixed = formulaForGoogleColumn(key, row1);
  if (!legacy || legacy === fixed) return false;
  return value === legacy.replace(/\s+/g, "");
}

export function mapHeadersToKeys(headerRow: string[], keyRow?: string[]): string[] {
  const columns = googlePayrollColumns();
  const byKey = new Map(columns.map((c) => [c.key, c.key]));
  const byLabel = new Map(columns.map((c) => [c.label.replace(/\s+/g, "").trim(), c.key]));
  return headerRow.map((header, index) => {
    const fromKeyRow = String(keyRow?.[index] || "").trim();
    if (fromKeyRow && byKey.has(fromKeyRow)) return fromKeyRow;
    const compact = String(header || "").replace(/\s+/g, "").trim();
    return byLabel.get(compact) || fromKeyRow || `custom_${index}`;
  });
}
