import { ERP_CLOUD_SYNC_EVENT } from "@/lib/cloudSync";
import { DEFAULT_EMPLOYEES, loadEmployees, saveEmployees, type StoredEmployee } from "@/lib/employeesStorage";
import {
  currentPeriodKey,
  loadPayroll,
  loadStoredPayrollRows,
  markPayrollRowsRemoved,
  recomputeNet,
  savePayroll,
  unmarkPayrollIdentity,
  type PayrollStoredRow,
} from "@/lib/payrollStorage";
import { isPayrollDemoId } from "@/lib/payrollDemoData";
import { n as parseNum } from "@/lib/islamPayrollEngine";
import {
  employeeMatchesPayrollCode,
  normalizePayrollCode,
  pickStoredRowForEmployee,
} from "@/lib/payrollRowMatch";
import { payrollCellDisplayValue, visiblePayrollSheetColumns } from "@/lib/payrollSheetLayout";
import { createBlankPayrollRow } from "@/lib/payrollSheetIo";
import { dropPayrollLiveSnapshots, loadPayrollLiveSnapshot, publishPayrollLiveSnapshots } from "@/lib/payrollLiveSnapshot";
import { ensureEmployeeFromPayrollRow } from "@/lib/payrollEmployeeEnsure";
import { loadPortalLogins, removePortalLogin, upsertPortalLogin } from "@/lib/portalLogins";

function withSheetCellValues(row: PayrollStoredRow): PayrollStoredRow {
  const columns = visiblePayrollSheetColumns();
  const next: PayrollStoredRow = { ...row, extra: { ...(row.extra || {}) } };
  for (const col of columns) {
    const value = payrollCellDisplayValue(row, col, columns);
    if (value == null || value === "") continue;
    if (col.custom) {
      next.extra = { ...(next.extra || {}), [col.key]: value };
      continue;
    }
    if (col.key === "extra") continue;
    (next as unknown as Record<string, unknown>)[col.key] = value;
  }
  return next;
}

export { normalizePayrollCode, employeeCodeCandidates, employeeMatchesPayrollCode } from "@/lib/payrollRowMatch";

export function findEmployeeForPayrollRow(
  row: Pick<PayrollStoredRow, "id" | "code" | "name">,
): StoredEmployee | undefined {
  const list = loadEmployees(DEFAULT_EMPLOYEES);
  const byId = list.find((emp) => emp.id === row.id || employeeMatchesPayrollCode(emp, row.id));
  if (byId) return byId;
  const byCode = list.filter((emp) => employeeMatchesPayrollCode(emp, row.code));
  if (byCode.length === 1) return byCode[0];
  const name = String(row.name || "").replace(/\s+/g, " ").trim();
  if (name) {
    const named = byCode.filter((emp) => emp.name.replace(/\s+/g, " ").trim() === name);
    if (named.length === 1) return named[0];
    const uniqueName = list.filter((emp) => emp.name.replace(/\s+/g, " ").trim() === name);
    if (uniqueName.length === 1) return uniqueName[0];
  }
  return byCode[0];
}

function syncSalaryCodeFromSheet(emp: StoredEmployee, row: Pick<PayrollStoredRow, "code" | "name">) {
  const code = String(row.code || "").trim();
  if (!code) return;
  if (String(emp.salaryCode || "").trim() === code) return;
  applyLinkedEmployeeFields(emp.id, { code });
}

export function applyLinkedEmployeeFields(employeeId: string, patch: Partial<PayrollStoredRow>) {
  if (!employeeId || isPayrollDemoId(employeeId)) return;
  const list = loadEmployees(DEFAULT_EMPLOYEES);
  const fromId = list.find((e) => e.id === employeeId);
  const fromRow = findEmployeeForPayrollRow({
    id: employeeId,
    code: patch.code,
    name: patch.name,
  });
  const emp = fromId || fromRow;
  if (!emp) return;
  const next: StoredEmployee = { ...emp };
  let changed = false;
  if (typeof patch.name === "string" && patch.name && next.name !== patch.name) {
    next.name = patch.name;
    changed = true;
  }
  if (typeof patch.jobTitle === "string" && patch.jobTitle && next.position !== patch.jobTitle) {
    next.position = patch.jobTitle;
    changed = true;
  }
  if (typeof patch.baseSalary === "string" && patch.baseSalary && next.salary !== patch.baseSalary) {
    next.salary = patch.baseSalary;
    changed = true;
  }
  if (typeof patch.code === "string" && patch.code.trim() && next.salaryCode !== patch.code.trim()) {
    next.salaryCode = patch.code.trim();
    changed = true;
  } else if (!next.salaryCode && patch.code) {
    next.salaryCode = String(patch.code);
    changed = true;
  }
  if (!changed) return;
  saveEmployees(list.map((e) => (e.id === emp.id ? next : e)));
  const login = loadPortalLogins().find((row) => row.employeeId === next.id);
  if (login && login.employeeName !== next.name) {
    upsertPortalLogin({ ...login, employeeName: next.name });
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(ERP_CLOUD_SYNC_EVENT));
  }
}

function rowOwnedByEmployee(
  row: Pick<PayrollStoredRow, "id" | "code">,
  emp: Pick<StoredEmployee, "id" | "salaryCode">,
) {
  if (row.id === emp.id) return true;
  return employeeMatchesPayrollCode(emp, row.code) || employeeMatchesPayrollCode(emp, row.id);
}

/** يشيل صف الكشف الحالي المطابق لكود الموظف حتى لا يرجع بعد الحذف */
export function removeEmployeePayrollRow(emp: Pick<StoredEmployee, "id" | "name" | "salaryCode">, periodKey?: string) {
  if (!emp.id || isPayrollDemoId(emp.id)) return;
  const key = periodKey || currentPeriodKey();
  const rows = loadPayroll(key);
  const matched = rows.filter((row) => rowOwnedByEmployee(row, emp));
  const ids = [...new Set([emp.id, ...matched.map((row) => row.id)].filter(Boolean))];
  markPayrollRowsRemoved(key, ids);
  savePayroll(
    rows.filter((row) => !rowOwnedByEmployee(row, emp)),
    key,
  );
  dropPayrollLiveSnapshots(emp);
  removePortalLogin(emp.id);
}

export function linkPayrollRowToEmployee(row: PayrollStoredRow, patch?: Partial<PayrollStoredRow>) {
  const merged = { ...row, ...patch, extra: { ...(row.extra || {}), ...(patch?.extra || {}) } };
  const emp = ensureEmployeeFromPayrollRow(merged) || findEmployeeForPayrollRow(merged);
  if (!emp) return;
  publishPayrollLiveSnapshots([merged], merged.periodKey || currentPeriodKey());
  applyLinkedEmployeeFields(emp.id, {
    ...patch,
    name: merged.name,
    jobTitle: merged.jobTitle,
    baseSalary: merged.baseSalary,
    code: merged.code,
  });
}

export function patchPayrollEmployeeRow(
  employeeId: string,
  patch: Partial<PayrollStoredRow>,
  periodKey?: string,
): PayrollStoredRow | undefined {
  const key = periodKey || currentPeriodKey();
  const rows = loadPayroll(key);
  const target = findPayrollRowForEmployee(employeeId, key);
  const targetId = target?.id || employeeId;
  const next = rows.map((r) => {
    if (r.id === targetId || r.id === employeeId) return recomputeNet({ ...r, ...patch }, key);
    return r;
  });
  savePayroll(next, key);
  applyLinkedEmployeeFields(employeeId, { ...target, ...patch });
  return next.find((r) => r.id === targetId) || next.find((r) => r.id === employeeId);
}

export function applyEmployeeToCurrentPayroll(emp: StoredEmployee) {
  if (isPayrollDemoId(emp.id)) return;
  const key = currentPeriodKey();
  unmarkPayrollIdentity(key, emp.id, emp.salaryCode);
  const salary = emp.salary ? String(parseNum(emp.salary) || 0) : "0";
  const code = String(emp.salaryCode || emp.id).trim();
  const fields = {
    name: emp.name || "موظف جديد",
    jobTitle: emp.position || "",
    baseSalary: salary,
    code,
  };
  const stored = loadStoredPayrollRows(key).find((row) => !row.isDemo && rowOwnedByEmployee(row, emp));
  if (stored) unmarkPayrollIdentity(key, stored.id, stored.code);
  const visible = loadPayroll(key).filter((row) => !row.isDemo && !isPayrollDemoId(row.id));
  if (!stored) {
    const blank = recomputeNet(
      {
        ...createBlankPayrollRow(fields.name, code),
        jobTitle: fields.jobTitle,
        baseSalary: salary,
      },
      key,
    );
    const withoutGenerated = visible.filter((row) => row.id !== emp.id && !rowOwnedByEmployee(row, emp));
    savePayroll([...withoutGenerated, blank], key);
    publishPayrollLiveSnapshots([blank], key);
    return;
  }
  const next = visible.map((row) =>
    row.id === stored.id ? recomputeNet({ ...row, ...fields }, key) : row,
  );
  const updated = next.some((row) => row.id === stored.id)
    ? next
    : [...next, recomputeNet({ ...stored, ...fields }, key)];
  savePayroll(updated, key);
  const saved = updated.find((row) => row.id === stored.id);
  if (saved) publishPayrollLiveSnapshots([saved], key);
}

export function loadEmployeePayrollRow(employeeId: string, periodKey?: string): PayrollStoredRow | undefined {
  return findPayrollRowForEmployee(employeeId, periodKey);
}

/** صف كشف المرتبات الخاص بالموظف — بالكود أولاً ثم المعرّف ثم الاسم */
export function findPayrollRowForEmployee(employeeId: string, periodKey?: string): PayrollStoredRow | undefined {
  if (!employeeId) return undefined;
  const key = periodKey || currentPeriodKey();
  const rows = loadStoredPayrollRows(key);
  const emp = loadEmployees(DEFAULT_EMPLOYEES).find((e) => e.id === employeeId);
  if (emp) {
    const picked = pickStoredRowForEmployee(rows, emp);
    if (picked) {
      syncSalaryCodeFromSheet(emp, picked);
      return picked;
    }
  }
  return rows.find((r) => r.id === employeeId) || rows.find((r) => employeeMatchesPayrollCode({ id: employeeId }, r.code));
}

/** بون الموظف: من الكشف إن وُجد، وإلا من بيانات ملف الموظف */
export function payslipRowForEmployee(employeeId: string, periodKey?: string): PayrollStoredRow | undefined {
  const key = periodKey || currentPeriodKey();
  const live = loadPayrollLiveSnapshot(employeeId, key);
  if (live) return withSheetCellValues(live);
  const found = findPayrollRowForEmployee(employeeId, key);
  if (found) return withSheetCellValues(found);
  const emp = loadEmployees(DEFAULT_EMPLOYEES).find((e) => e.id === employeeId);
  if (!emp) return undefined;
  return recomputeNet(
    {
      id: emp.id,
      name: emp.name,
      code: emp.salaryCode || emp.id,
      jobTitle: emp.position || "",
      baseSalary: emp.salary || "0",
      incentives: "0",
      deductions: "0",
      extraIncentive: "0",
      extraDeduction: "0",
      tax: "0",
      insurance: "0",
      net: "0",
      periodKey: key,
    },
    key,
  );
}
