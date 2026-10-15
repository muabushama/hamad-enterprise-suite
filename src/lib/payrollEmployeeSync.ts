import { ERP_CLOUD_SYNC_EVENT } from "@/lib/cloudSync";
import { isIdTombstoned, unmarkTombstoneIds } from "@/lib/cloudSyncMerge";
import { employeeSystemCode, ERP_EMPLOYEES_CHANGED_EVENT, loadEmployees, saveEmployees, type StoredEmployee } from "@/lib/employeesStorage";
import {
  currentPeriodKey,
  isPayrollIdentityRemoved,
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
import { isPayrollLocked, loadPayrollRun, transitionPayrollRun } from "@/lib/payrollIslamStorage";
import {
  alignGooglePayrollCodesFromEmployees,
  ensureGooglePayrollRun,
  loadGooglePayrollLive,
  loadGooglePayrollRun,
  upsertGooglePayrollEmployeeRow,
} from "@/lib/googlePayrollStorage";
import { hydratePayrollRowFromGoogle } from "@/lib/googlePayrollSheet";
import {
  employeeMatchesPayrollCode,
  normalizePayrollCode,
  payrollCodesMatch,
  pickStoredRowForEmployee,
} from "@/lib/payrollRowMatch";
import { payrollCellDisplayValue, visiblePayrollSheetColumns } from "@/lib/payrollSheetLayout";
import { createBlankPayrollRow } from "@/lib/payrollSheetIo";
import { dropPayrollLiveSnapshots, loadPayrollLiveSnapshot, publishPayrollLiveSnapshots } from "@/lib/payrollLiveSnapshot";
import { ensureEmployeeFromPayrollRow } from "@/lib/payrollEmployeeEnsure";
import { loadPortalLogins, removePortalLogin, upsertPortalLogin } from "@/lib/portalLogins";
import { isEmployeePurged } from "@/lib/hrPurgedEmployees";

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

function salaryEq(left?: string, right?: string) {
  const a = Number(String(left || "").replace(/,/g, ""));
  const b = Number(String(right || "").replace(/,/g, ""));
  if (Number.isFinite(a) && Number.isFinite(b)) return Math.abs(a - b) < 0.005;
  return String(left || "") === String(right || "");
}

export function findEmployeeForPayrollRow(
  row: Pick<PayrollStoredRow, "id" | "code" | "name">,
): StoredEmployee | undefined {
  const list = loadEmployees([]);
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
  const list = loadEmployees([]);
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
  if (patch.baseSalary != null && String(patch.baseSalary).trim() && !salaryEq(next.salary, String(patch.baseSalary))) {
    next.salary = String(patch.baseSalary).replace(/,/g, "").trim();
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
  if (isPayrollDemoId(emp.id) || isEmployeePurged(emp.id)) return;
  const key = currentPeriodKey();
  const lockedRun = loadPayrollRun(key);
  if (lockedRun && isPayrollLocked(lockedRun.status)) {
    try {
      transitionPayrollRun(key, "review", "hr", "إدخال موظف من قسم الموظفين");
    } catch {
      /* الحالة قد تكون غير مسموحة — نكمل الحفظ */
    }
  }
  unmarkPayrollIdentity(key, emp.id, emp.salaryCode);
  unmarkTombstoneIds("erp_employees_v1", [emp.id, emp.salaryCode || ""]);
  const salary = emp.salary ? String(parseNum(emp.salary) || 0) : "0";
  const code = employeeSystemCode(emp);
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
        id: emp.id,
        jobTitle: fields.jobTitle,
        baseSalary: salary,
        code,
      },
      key,
    );
    const withoutGenerated = visible.filter((row) => row.id !== emp.id && !rowOwnedByEmployee(row, emp));
    savePayroll([...withoutGenerated, blank], key, { stamp: false, source: "system" });
    publishPayrollLiveSnapshots([blank], key);
    ensureGooglePayrollRun(key);
    upsertGooglePayrollEmployeeRow(key, emp, blank);
    appendEmployeeRowToGoogleSheet(key, emp);
    return;
  }
  const next = visible.map((row) =>
    row.id === stored.id ? recomputeNet({ ...row, ...fields }, key) : row,
  );
  const updated = next.some((row) => row.id === stored.id)
    ? next
    : [...next, recomputeNet({ ...stored, ...fields }, key)];
  savePayroll(updated, key, { stamp: false, source: "system" });
  const saved = updated.find((row) => row.id === stored.id);
  if (saved) publishPayrollLiveSnapshots([saved], key);
  ensureGooglePayrollRun(key);
  upsertGooglePayrollEmployeeRow(key, emp, saved || stored);
  appendEmployeeRowToGoogleSheet(key, emp);
}

/** جهاز تاني استلم الموظف من السحابة — يكتب صف الكشف لو ناقص، من غير ما يلمس صف موجود */
export function syncMissingEmployeesToGooglePayroll(periodKey?: string): number {
  const key = periodKey || currentPeriodKey();
  const employees = loadEmployees([]).filter(
    (emp) => !emp.isDemo && !isPayrollDemoId(emp.id) && !isIdTombstoned("erp_employees_v1", emp.id),
  );
  if (!employees.length) return 0;
  // الفترة المربوطة بشيت: الصفوف بتيجي من الشيت بس، والموظف الجديد بيتضاف للشيت وقت حفظه
  if (loadGooglePayrollRun(key)?.spreadsheetId) return 0;
  ensureGooglePayrollRun(key);
  let added = 0;
  for (const emp of employees) {
    const run = loadGooglePayrollRun(key);
    if (!run) return added;
    const code = employeeSystemCode(emp);
    if (isPayrollIdentityRemoved(key, emp.id, code)) continue;
    const exists = run.rows.some(
      (row) =>
        row.employeeId === emp.id ||
        payrollCodesMatch(row.code, code) ||
        payrollCodesMatch(row.id, emp.id),
    );
    if (exists) continue;
    upsertGooglePayrollEmployeeRow(key, emp);
    added += 1;
  }
  alignGooglePayrollCodesFromEmployees(key);
  return added;
}

let employeeGoogleMirrorInstalled = false;

export function installEmployeeGooglePayrollMirror() {
  if (typeof window === "undefined" || employeeGoogleMirrorInstalled) return;
  employeeGoogleMirrorInstalled = true;
  const run = () => {
    try {
      syncMissingEmployeesToGooglePayroll();
    } catch {
      /* ignore */
    }
  };
  window.addEventListener(ERP_EMPLOYEES_CHANGED_EVENT, run);
  window.addEventListener(ERP_CLOUD_SYNC_EVENT, run);
  run();
}

/** موظف من قسم الموظفين ومش في الشيت: صف جديد تحت آخر صف بمعادلات العميل — من غير لمس باقي الشيت */
function appendEmployeeRowToGoogleSheet(periodKey: string, emp: StoredEmployee) {
  if (!loadGooglePayrollRun(periodKey)?.spreadsheetId) return;
  void import("@/lib/googlePayrollSync")
    .then(({ appendEmployeeToGoogleSheet }) => appendEmployeeToGoogleSheet(periodKey, emp))
    .catch(() => undefined);
}

export function loadEmployeePayrollRow(employeeId: string, periodKey?: string): PayrollStoredRow | undefined {
  return findPayrollRowForEmployee(employeeId, periodKey);
}

/** صف كشف المرتبات الخاص بالموظف — بالكود أولاً ثم المعرّف ثم الاسم */
export function findPayrollRowForEmployee(employeeId: string, periodKey?: string): PayrollStoredRow | undefined {
  if (!employeeId) return undefined;
  const key = periodKey || currentPeriodKey();
  const rows = loadStoredPayrollRows(key);
  const emp = loadEmployees([]).find((e) => e.id === employeeId);
  if (emp) {
    const picked = pickStoredRowForEmployee(rows, emp);
    if (picked) {
      syncSalaryCodeFromSheet(emp, picked);
      return picked;
    }
  }
  return rows.find((r) => r.id === employeeId) || rows.find((r) => employeeMatchesPayrollCode({ id: employeeId }, r.code));
}

function googlePayslipRow(employeeId: string, periodKey: string): PayrollStoredRow | undefined {
  const live = loadGooglePayrollLive(employeeId, periodKey);
  if (live) return hydratePayrollRowFromGoogle(live);
  const run = loadGooglePayrollRun(periodKey);
  const row = run?.rows.find((item) => item.employeeId === employeeId || item.id === employeeId);
  return row ? hydratePayrollRowFromGoogle(row) : undefined;
}

/** بون الموظف: من شيت جوجل أولاً، وبعدين الكشف المحلي، وإلا من ملف الموظف */
export function payslipRowForEmployee(employeeId: string, periodKey?: string): PayrollStoredRow | undefined {
  const key = periodKey || currentPeriodKey();
  const fromGoogle = googlePayslipRow(employeeId, key);
  if (fromGoogle) return fromGoogle;
  const live = loadPayrollLiveSnapshot(employeeId, key);
  if (live) return withSheetCellValues(live);
  const found = findPayrollRowForEmployee(employeeId, key);
  if (found) return withSheetCellValues(found);
  const emp = loadEmployees([]).find((e) => e.id === employeeId);
  if (!emp) return undefined;
  return recomputeNet(
    {
      id: emp.id,
      name: emp.name,
      code: employeeSystemCode(emp),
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
