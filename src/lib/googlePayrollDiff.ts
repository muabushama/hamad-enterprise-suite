import { n } from "@/lib/islamPayrollEngine";
import { isGoogleComputedKey, isGoogleEditableKey, isGoogleIdentityKey } from "@/lib/googlePayrollColumns";
import type { GoogleChangeSource, GooglePayrollRow } from "@/lib/googlePayrollStorage";

export type GoogleFieldChange = {
  employeeId: string;
  payrollRowId: string;
  field: string;
  systemValue: string;
  googleValue: string;
  lastSyncedValue?: string;
};

export type GoogleSyncPreview = {
  modifiedEmployees: number;
  addedRows: number;
  removedRows: number;
  salaryChanges: number;
  bonusChanges: number;
  deductionChanges: number;
  conflicts: GoogleFieldChange[];
  changes: GoogleFieldChange[];
  missingEmployeeIds: string[];
  missingRequiredColumns: string[];
  formulaErrors: string[];
  duplicateEmployeeIds: string[];
};

const FORMULA_ERROR = /#(REF|VALUE|DIV\/0|N\/A|NAME|NULL|NUM)!/i;

export function cellHash(value: unknown) {
  return String(value ?? "").trim();
}

export function rowContentHash(row: Pick<GooglePayrollRow, "employeeId" | "payrollRowId"> & Record<string, unknown>) {
  const keys = Object.keys(row)
    .filter((key) => isGoogleEditableKey(key) || key === "code" || key === "jobTitle")
    .sort();
  return keys.map((key) => `${key}=${cellHash(row[key])}`).join("|");
}

export function runRowsHash(rows: GooglePayrollRow[]) {
  return rows
    .map((row) => `${row.employeeId}:${row.payrollRowId}:${rowContentHash(row)}`)
    .sort()
    .join(";;");
}

export function isFormulaError(value: string) {
  return FORMULA_ERROR.test(String(value || ""));
}

function asText(value: unknown) {
  return value == null ? "" : String(value);
}

export function detectGoogleConflicts(
  systemRows: GooglePayrollRow[],
  googleRows: GooglePayrollRow[],
  lastSyncedRows: GooglePayrollRow[] = [],
): GoogleFieldChange[] {
  const lastById = new Map(lastSyncedRows.map((r) => [r.employeeId || r.payrollRowId, r]));
  const googleById = new Map(googleRows.map((r) => [r.employeeId || r.payrollRowId, r]));
  const conflicts: GoogleFieldChange[] = [];
  for (const system of systemRows) {
    const id = system.employeeId || system.payrollRowId;
    const google = googleById.get(id);
    if (!google) continue;
    const last = lastById.get(id);
    const fields = new Set([...Object.keys(system), ...Object.keys(google)]);
    for (const field of fields) {
      if (isGoogleIdentityKey(field) || isGoogleComputedKey(field) || field === "extra" || field === "formulas" || field === "computed") {
        continue;
      }
      if (!isGoogleEditableKey(field) && field !== "jobTitle") continue;
      const systemValue = asText((system as Record<string, unknown>)[field]);
      const googleValue = asText((google as Record<string, unknown>)[field]);
      if (systemValue === googleValue) continue;
      const lastValue = last ? asText((last as Record<string, unknown>)[field]) : undefined;
      const systemChanged = lastValue != null && systemValue !== lastValue;
      const googleChanged = lastValue != null && googleValue !== lastValue;
      if (systemChanged && googleChanged) {
        conflicts.push({
          employeeId: system.employeeId,
          payrollRowId: system.payrollRowId,
          field,
          systemValue,
          googleValue,
          lastSyncedValue: lastValue,
        });
      }
    }
  }
  return conflicts;
}

export function previewGoogleSync(systemRows: GooglePayrollRow[], googleRows: GooglePayrollRow[]): GoogleSyncPreview {
  const systemIds = new Set(systemRows.map((r) => r.employeeId).filter(Boolean));
  const googleIds = googleRows.map((r) => r.employeeId);
  const seen = new Set<string>();
  const duplicateEmployeeIds: string[] = [];
  for (const id of googleIds) {
    if (!id) continue;
    if (seen.has(id)) duplicateEmployeeIds.push(id);
    seen.add(id);
  }
  const googleById = new Map(googleRows.filter((r) => r.employeeId).map((r) => [r.employeeId, r]));
  const changes: GoogleFieldChange[] = [];
  for (const system of systemRows) {
    const google = googleById.get(system.employeeId);
    if (!google) continue;
    for (const field of ["baseSalary", "allowance1", "bonuses", "grants", "withdrawals", "debtRepayment", "incentiveFixed"] as const) {
      const systemValue = asText(system[field]);
      const googleValue = asText(google[field]);
      if (systemValue === googleValue) continue;
      changes.push({
        employeeId: system.employeeId,
        payrollRowId: system.payrollRowId,
        field,
        systemValue,
        googleValue,
      });
    }
  }
  return {
    modifiedEmployees: new Set(changes.map((c) => c.employeeId)).size,
    addedRows: googleRows.filter((r) => r.employeeId && !systemIds.has(r.employeeId)).length,
    removedRows: systemRows.filter((r) => r.employeeId && !seen.has(r.employeeId)).length,
    salaryChanges: changes.filter((c) => c.field === "baseSalary").length,
    bonusChanges: changes.filter((c) => c.field === "bonuses" || c.field === "grants").length,
    deductionChanges: changes.filter((c) => c.field === "withdrawals" || c.field === "debtRepayment").length,
    conflicts: [],
    changes,
    missingEmployeeIds: googleRows.filter((r) => !String(r.employeeId || "").trim()).map((r) => r.payrollRowId || r.name || "صف جديد"),
    missingRequiredColumns: [],
    formulaErrors: googleRows.flatMap((row) =>
      Object.entries(row.computed || {}).filter(([, value]) => isFormulaError(String(value))).map(([field, value]) => `${row.employeeId || row.name}:${field}=${value}`),
    ),
    duplicateEmployeeIds,
  };
}

export function applyGoogleFieldChoices(
  systemRows: GooglePayrollRow[],
  googleRows: GooglePayrollRow[],
  choices: Record<string, "system" | "google" | "ignore">,
): GooglePayrollRow[] {
  const googleById = new Map(googleRows.map((r) => [r.employeeId || r.payrollRowId, r]));
  const googleByCode = new Map(googleRows.filter((r) => r.code).map((r) => [String(r.code).trim().toLowerCase(), r]));
  const used = new Set<string>();
  const merged = systemRows.map((system) => {
    const google =
      googleById.get(system.employeeId || system.payrollRowId) ||
      googleByCode.get(String(system.code || "").trim().toLowerCase());
    if (!google) return system;
    used.add(google.employeeId || google.payrollRowId || google.code || "");
    const next = { ...system, extra: { ...(system.extra || {}), ...(google.extra || {}) } };
    for (const field of Object.keys(google)) {
      if (field === "extra" || field === "formulas" || field === "computed") continue;
      if (isGoogleIdentityKey(field)) continue;
      const key = `${system.employeeId || google.employeeId}:${field}`;
      const choice = choices[key] || "google";
      if (choice === "ignore" || choice === "system") continue;
      (next as Record<string, unknown>)[field] = (google as Record<string, unknown>)[field];
    }
    next.employeeId = google.employeeId || system.employeeId;
    next.payrollRowId = google.payrollRowId || system.payrollRowId;
    next.formulas = { ...(system.formulas || {}), ...(google.formulas || {}) };
    next.computed = { ...(system.computed || {}), ...(google.computed || {}) };
    return next;
  });
  const added = googleRows.filter((row) => {
    const id = row.employeeId || row.payrollRowId || row.code || "";
    return Boolean(id) && !used.has(id) && !merged.some((item) => (item.employeeId && item.employeeId === row.employeeId) || (item.code && item.code === row.code));
  });
  return [...merged, ...added];
}

export function numericEq(a?: string, b?: string) {
  return Math.abs(n(a) - n(b)) < 0.005;
}

export function sourceOfChange(fromGoogle: boolean): GoogleChangeSource {
  return fromGoogle ? "GOOGLE_SHEETS" : "SYSTEM";
}
