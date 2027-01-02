import { loadEmployees, nextEmployeeId, saveEmployees, type StoredEmployee } from "@/lib/employeesStorage";
import { isIdTombstoned, unmarkTombstoneIds } from "@/lib/cloudSyncMerge";
import { isEmployeePurged, unmarkEmployeesPurged } from "@/lib/hrPurgedEmployees";
import { hasCloudSync, pinLocalSyncKey, pushEmployeesNow } from "@/lib/cloudSync";
import { isPayrollDemoId } from "@/lib/payrollDemoData";
import { employeeMatchesPayrollCode, normalizePayrollCode } from "@/lib/payrollRowMatch";
import { currentPeriodKey, unmarkPayrollIdentity, type PayrollStoredRow } from "@/lib/payrollStorage";
import { listGooglePayrollPeriods, loadGooglePayrollRun } from "@/lib/googlePayrollStorage";
import { loadPortalLogins, upsertPortalLogin } from "@/lib/portalLogins";
import { toast } from "sonner";

export type SheetPayrollEmployeeRow = Pick<PayrollStoredRow, "id" | "code" | "name" | "jobTitle" | "baseSalary" | "isDemo"> & {
  computed?: Record<string, string>;
  employeeId?: string;
};

export type EnsurePayrollEmployeeOptions = {
  /** صف الشيت الحي مرجع: لو اتقفل أو اتمسح محليًا يرجع ملفه في الموظفين */
  fromLiveSheet?: boolean;
};

function sheetSalaryOf(row: SheetPayrollEmployeeRow): string {
  return String(row.computed?.baseSalary || row.baseSalary || "").trim();
}

function sheetEmpIdFromCode(code: string): string {
  const norm = normalizePayrollCode(code);
  const emp = norm.match(/^emp-(\d+)$/i);
  if (emp) return `EMP-${emp[1].padStart(3, "0")}`;
  if (/^\d+$/.test(norm)) return `EMP-${norm.padStart(3, "0")}`;
  return "";
}

function rowIdentities(row: SheetPayrollEmployeeRow): string[] {
  return [...new Set([row.employeeId, row.id, row.code].map((value) => String(value || "").trim()).filter(Boolean))];
}

function isSyntheticPayrollId(value?: string | null): boolean {
  return /^(grow_|unlinked_)/i.test(String(value || "").trim());
}

function preferredSheetEmployeeId(row: SheetPayrollEmployeeRow): string {
  for (const value of [row.employeeId, row.id, row.code]) {
    const id = String(value || "").trim();
    if (!id || isSyntheticPayrollId(id)) continue;
    if (/^EMP-/i.test(id)) return id.replace(/^emp-/i, "EMP-");
  }
  return sheetEmpIdFromCode(String(row.code || row.employeeId || row.id || ""));
}

function normalizePersonName(value?: string | null): string {
  return String(value || "").replace(/\s+/g, " ").trim();
}

function isPlaceholderName(name: string): boolean {
  return !name || /^(موظف(\s+\d+)?|موظف جديد|صف إضافي)$/.test(name);
}

function namesMatch(left?: string | null, right?: string | null): boolean {
  const a = normalizePersonName(left);
  const b = normalizePersonName(right);
  return Boolean(a && b && a === b);
}

function findExisting(
  row: SheetPayrollEmployeeRow,
  list: StoredEmployee[],
  options?: EnsurePayrollEmployeeOptions,
): StoredEmployee | undefined {
  const ids = rowIdentities(row);
  const name = normalizePersonName(row.name);
  if (name && !isPlaceholderName(name)) {
    const uniqueName = list.filter((emp) => namesMatch(emp.name, name));
    if (uniqueName.length === 1) return uniqueName[0];
  }
  const byId = list.find((emp) => ids.some((id) => emp.id === id || employeeMatchesPayrollCode(emp, id)));
  if (byId) {
    if (
      !options?.fromLiveSheet ||
      isPlaceholderName(name) ||
      isPlaceholderName(normalizePersonName(byId.name)) ||
      namesMatch(byId.name, name)
    ) {
      return byId;
    }
    return undefined;
  }
  const byCode = list.filter((emp) => ids.some((id) => employeeMatchesPayrollCode(emp, id)));
  if (byCode.length === 1) {
    if (isPlaceholderName(name) || namesMatch(byCode[0].name, name)) return byCode[0];
    return undefined;
  }
  if (name) {
    const named = byCode.filter((emp) => namesMatch(emp.name, name));
    if (named.length === 1) return named[0];
  }
  return undefined;
}

function refreshPortalName(emp: StoredEmployee) {
  const login = loadPortalLogins().find((row) => row.employeeId === emp.id);
  if (!login) return;
  if (login.employeeName === emp.name) return;
  upsertPortalLogin({ ...login, employeeName: emp.name });
}

function salaryEq(left?: string, right?: string) {
  const a = Number(String(left || "").replace(/,/g, ""));
  const b = Number(String(right || "").replace(/,/g, ""));
  if (Number.isFinite(a) && Number.isFinite(b)) return Math.abs(a - b) < 0.005;
  return String(left || "") === String(right || "");
}

function sheetText(row: SheetPayrollEmployeeRow, ...keys: string[]): string {
  const rec = row as Record<string, unknown>;
  const computed = row.computed || {};
  for (const key of keys) {
    const value = String(rec[key] ?? computed[key] ?? "").trim();
    if (value) return value;
  }
  return "";
}

function applySheetFields(base: StoredEmployee, row: SheetPayrollEmployeeRow, nextName: string, code: string): StoredEmployee {
  const nextJob = sheetText(row, "jobTitle", "position") || base.position;
  const nextSalary = sheetSalaryOf(row) || base.salary;
  const department = sheetText(row, "department") || base.department;
  const phone = sheetText(row, "phone", "phone1") || base.phone;
  const insured = sheetText(row, "insuredSalary");
  const notes = insured && !String(base.notes || "").includes(insured) ? [base.notes, `الراتب التأميني: ${insured}`].filter(Boolean).join(" — ") : base.notes;
  return {
    ...base,
    name: nextName,
    salaryCode: code || base.salaryCode,
    position: nextJob,
    salary: nextSalary,
    department,
    phone,
    notes,
    updatedAtMs: Date.now(),
  };
}

function applyRowToEmployee(existing: StoredEmployee | undefined, row: SheetPayrollEmployeeRow, list: StoredEmployee[]): { list: StoredEmployee[]; emp?: StoredEmployee; changed: boolean } {
  const code = String(row.code || row.employeeId || (!isSyntheticPayrollId(row.id) ? row.id : "") || "").trim();
  const name = normalizePersonName(row.name);
  if (!code && !name) return { list, emp: existing, changed: false };
  const placeholder = isPlaceholderName(name);
  const nextName = placeholder ? existing?.name || name || code : name;

  if (existing) {
    const next = applySheetFields(existing, row, nextName, code);
    const changed =
      next.name !== existing.name ||
      next.salaryCode !== existing.salaryCode ||
      next.position !== existing.position ||
      next.department !== existing.department ||
      next.phone !== existing.phone ||
      next.notes !== existing.notes ||
      !salaryEq(next.salary, existing.salary);
    if (!changed) return { list, emp: existing, changed: false };
    refreshPortalName(next);
    return {
      list: list.map((emp) => (emp.id === existing.id ? next : emp)),
      emp: next,
      changed: true,
    };
  }

  const preferredId = preferredSheetEmployeeId({ ...row, code: code || row.code });
  const hasRealName = Boolean(nextName) && !placeholder;
  if (!preferredId && (!code || isSyntheticPayrollId(code)) && !hasRealName) {
    return { list, emp: existing, changed: false };
  }
  const taken = preferredId ? list.some((emp) => emp.id === preferredId) : true;
  const id = !taken && preferredId ? preferredId : nextEmployeeId(list);
  const createdCode = code || id;
  const created = applySheetFields(
    {
      id,
      name: nextName || createdCode,
      department: "",
      position: "",
      phone: "",
      salary: "0",
      joinDate: new Date().toISOString().slice(0, 10),
      status: "active",
      salaryCode: createdCode,
    },
    row,
    nextName || createdCode,
    createdCode,
  );
  return { list: [...list, created], emp: created, changed: true };
}

/** يجهّز ملف الموظف من صف الشيت: كود جديد ينشئه، وكود/اسم متغيّر يحدّث القائمة */
export function ensureEmployeeFromPayrollRow(row: PayrollStoredRow): StoredEmployee | undefined {
  const result = ensureEmployeesFromPayrollRows([row]);
  return result[0];
}

function reviveSheetRow(row: SheetPayrollEmployeeRow) {
  const derivedId = preferredSheetEmployeeId(row);
  const ids = [...rowIdentities(row), derivedId];
  unmarkEmployeesPurged(ids);
  unmarkTombstoneIds("erp_employees_v1", ids);
  unmarkPayrollIdentity(currentPeriodKey(), ...ids);
}

export function ensureEmployeesFromPayrollRows(
  rows: SheetPayrollEmployeeRow[],
  options?: EnsurePayrollEmployeeOptions,
): Array<StoredEmployee | undefined> {
  let list = loadEmployees([]);
  let changed = false;
  const out: Array<StoredEmployee | undefined> = [];
  for (const row of rows) {
    if (!row || isPayrollDemoId(row.id) || isPayrollDemoId(row.employeeId) || row.isDemo) {
      out.push(undefined);
      continue;
    }
    if (options?.fromLiveSheet) reviveSheetRow(row);
    const existing = findExisting(row, list, options);
    const derivedId = preferredSheetEmployeeId(row);
    if (!options?.fromLiveSheet && isEmployeePurged(existing?.id, row.employeeId, row.id, row.code, derivedId)) {
      out.push(undefined);
      continue;
    }
    if (
      !options?.fromLiveSheet &&
      !existing &&
      (isIdTombstoned("erp_employees_v1", row.employeeId) ||
        isIdTombstoned("erp_employees_v1", row.id) ||
        isIdTombstoned("erp_employees_v1", derivedId))
    ) {
      out.push(undefined);
      continue;
    }
    const next = applyRowToEmployee(existing, row, list);
    list = next.list;
    changed = changed || next.changed;
    out.push(next.emp);
  }
  if (changed) {
    saveEmployees(list);
  }
  return out;
}

let googlePayrollEnsureInflight = false;

/** صفوف شيت المرتبات الحالية تتعمل ملفات موظفين لو ناقصة */
export function ensureEmployeesFromGooglePayroll(): Array<StoredEmployee | undefined> {
  if (googlePayrollEnsureInflight) return [];
  googlePayrollEnsureInflight = true;
  try {
    const periods = new Set<string>([currentPeriodKey(), ...listGooglePayrollPeriods()]);
    const rows: SheetPayrollEmployeeRow[] = [];
    const seen = new Set<string>();
    for (const period of periods) {
      for (const row of loadGooglePayrollRun(period)?.rows || []) {
        if (!row || row.isDemo) continue;
        const key = `${row.employeeId || ""}:${row.id || ""}:${row.code || ""}:${row.name || ""}`;
        if (seen.has(key)) continue;
        seen.add(key);
        rows.push({
          ...row,
          id: row.employeeId || row.id,
          employeeId: row.employeeId,
        });
      }
    }
    return ensureEmployeesFromPayrollRows(rows, { fromLiveSheet: true });
  } finally {
    googlePayrollEnsureInflight = false;
  }
}

/** يسمع الاسم والوظيفة والراتب من صف الشيت على ملف الموظفين ويرفعهم للسحابة */
export async function syncSheetPayrollToEmployees(
  rows: SheetPayrollEmployeeRow[],
  options?: EnsurePayrollEmployeeOptions,
): Promise<Array<StoredEmployee | undefined>> {
  const prepared = rows
    .filter((row): row is SheetPayrollEmployeeRow => Boolean(row))
    .map((row) => ({
      ...row,
      name: String(row.name || "").replace(/\s+/g, " ").trim(),
      jobTitle: String(row.jobTitle || "").trim(),
      baseSalary: sheetSalaryOf(row),
    }));
  const out = ensureEmployeesFromPayrollRows(prepared, options);
  pinLocalSyncKey("erp_employees_v1");
  try {
    await pushEmployeesNow();
  } catch (err) {
    if (!hasCloudSync() || typeof window === "undefined") return out;
    toast.error(err instanceof Error ? err.message : "تعذر رفع الموظفين للسحابة");
  }
  return out;
}

export function employeeAccountLabel(emp: Pick<StoredEmployee, "id" | "name" | "salaryCode">): string {
  const code = String(emp.salaryCode || emp.id).trim();
  const name = String(emp.name || "").replace(/\s+/g, " ").trim() || code;
  return `${name} — ${code}`;
}
