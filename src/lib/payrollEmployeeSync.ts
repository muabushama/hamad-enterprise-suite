import { DEFAULT_EMPLOYEES, loadEmployees, saveEmployees, type StoredEmployee } from "@/lib/employeesStorage";
import {
  currentPeriodKey,
  loadPayroll,
  recomputeNet,
  savePayroll,
  type PayrollStoredRow,
} from "@/lib/payrollStorage";
import { isPayrollDemoId } from "@/lib/payrollDemoData";
import { n as parseNum } from "@/lib/islamPayrollEngine";

export function applyLinkedEmployeeFields(employeeId: string, patch: Partial<PayrollStoredRow>) {
  if (!employeeId || isPayrollDemoId(employeeId)) return;
  const list = loadEmployees(DEFAULT_EMPLOYEES);
  const emp = list.find((e) => e.id === employeeId);
  if (!emp) return;
  const next: StoredEmployee = { ...emp };
  let changed = false;
  if (typeof patch.name === "string") {
    next.name = patch.name;
    changed = true;
  }
  if (typeof patch.jobTitle === "string") {
    next.position = patch.jobTitle;
    changed = true;
  }
  if (typeof patch.baseSalary === "string") {
    next.salary = patch.baseSalary;
    changed = true;
  }
  if (typeof patch.code === "string") {
    next.salaryCode = patch.code;
    changed = true;
  }
  if (!changed) return;
  saveEmployees(list.map((e) => (e.id === employeeId ? next : e)));
}

export function patchPayrollEmployeeRow(
  employeeId: string,
  patch: Partial<PayrollStoredRow>,
  periodKey?: string,
): PayrollStoredRow | undefined {
  const key = periodKey || currentPeriodKey();
  const rows = loadPayroll(key);
  const next = rows.map((r) => (r.id === employeeId ? recomputeNet({ ...r, ...patch }, key) : r));
  savePayroll(next, key);
  applyLinkedEmployeeFields(employeeId, patch);
  return next.find((r) => r.id === employeeId);
}

export function applyEmployeeToCurrentPayroll(emp: StoredEmployee) {
  if (isPayrollDemoId(emp.id)) return;
  const key = currentPeriodKey();
  const rows = loadPayroll(key);
  if (!rows.some((r) => r.id === emp.id)) return;
  const salary = emp.salary ? String(parseNum(emp.salary)) : "";
  savePayroll(
    rows.map((r) =>
      r.id === emp.id
        ? recomputeNet(
            {
              ...r,
              name: emp.name || r.name,
              jobTitle: emp.position || r.jobTitle,
              baseSalary: salary || r.baseSalary,
              code: emp.salaryCode || r.code,
            },
            key,
          )
        : r,
    ),
    key,
  );
}

export function loadEmployeePayrollRow(employeeId: string, periodKey?: string): PayrollStoredRow | undefined {
  return loadPayroll(periodKey || currentPeriodKey()).find((r) => r.id === employeeId);
}
