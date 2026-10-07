import { loadEmployees, nextEmployeeId, saveEmployees, type StoredEmployee } from "@/lib/employeesStorage";
import { isIdTombstoned } from "@/lib/cloudSyncMerge";
import { isEmployeePurged } from "@/lib/hrPurgedEmployees";
import { hasCloudSync, pinLocalSyncKey, pushEmployeesNow } from "@/lib/cloudSync";
import { isPayrollDemoId } from "@/lib/payrollDemoData";
import { employeeMatchesPayrollCode, normalizePayrollCode } from "@/lib/payrollRowMatch";
import type { PayrollStoredRow } from "@/lib/payrollStorage";
import { loadPortalLogins, upsertPortalLogin } from "@/lib/portalLogins";
import { toast } from "sonner";

export type SheetPayrollEmployeeRow = Pick<PayrollStoredRow, "id" | "code" | "name" | "jobTitle" | "baseSalary" | "isDemo"> & {
  computed?: Record<string, string>;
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

function findExisting(row: Pick<PayrollStoredRow, "id" | "code" | "name">, list: StoredEmployee[]): StoredEmployee | undefined {
  const byId = list.find((emp) => emp.id === row.id || employeeMatchesPayrollCode(emp, row.id));
  if (byId) return byId;
  const byCode = list.filter((emp) => employeeMatchesPayrollCode(emp, row.code));
  if (byCode.length === 1) return byCode[0];
  const name = String(row.name || "").replace(/\s+/g, " ").trim();
  if (name) {
    const named = byCode.filter((emp) => emp.name.replace(/\s+/g, " ").trim() === name);
    if (named.length === 1) return named[0];
  }
  return byCode[0];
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

function applyRowToEmployee(existing: StoredEmployee | undefined, row: SheetPayrollEmployeeRow, list: StoredEmployee[]): { list: StoredEmployee[]; emp?: StoredEmployee; changed: boolean } {
  const code = String(row.code || row.id || "").trim();
  const name = String(row.name || "").replace(/\s+/g, " ").trim();
  if (!code) return { list, emp: existing, changed: false };
  const placeholder = !name || /^(موظف(\s+\d+)?|موظف جديد|صف إضافي)$/.test(name);
  const nextName = placeholder ? existing?.name || name || code : name;
  const nextJob = String(row.jobTitle || "").trim();
  const nextSalary = sheetSalaryOf(row);

  if (existing) {
    const next: StoredEmployee = {
      ...existing,
      name: nextName,
      salaryCode: code,
      position: nextJob || existing.position,
      salary: nextSalary || existing.salary,
    };
    const changed =
      next.name !== existing.name ||
      next.salaryCode !== existing.salaryCode ||
      next.position !== existing.position ||
      !salaryEq(next.salary, existing.salary);
    if (!changed) return { list, emp: existing, changed: false };
    refreshPortalName(next);
    return {
      list: list.map((emp) => (emp.id === existing.id ? next : emp)),
      emp: next,
      changed: true,
    };
  }

  const preferredId = sheetEmpIdFromCode(code);
  const taken = preferredId ? list.some((emp) => emp.id === preferredId) : true;
  const id = !taken && preferredId ? preferredId : nextEmployeeId(list);
  const created: StoredEmployee = {
    id,
    name: nextName,
    department: "",
    position: nextJob,
    phone: "",
    salary: nextSalary || "0",
    joinDate: new Date().toISOString().slice(0, 10),
    status: "active",
    salaryCode: code,
  };
  return { list: [...list, created], emp: created, changed: true };
}

/** يجهّز ملف الموظف من صف الشيت: كود جديد ينشئه، وكود/اسم متغيّر يحدّث القائمة */
export function ensureEmployeeFromPayrollRow(row: PayrollStoredRow): StoredEmployee | undefined {
  const result = ensureEmployeesFromPayrollRows([row]);
  return result[0];
}

export function ensureEmployeesFromPayrollRows(rows: SheetPayrollEmployeeRow[]): Array<StoredEmployee | undefined> {
  let list = loadEmployees([]);
  let changed = false;
  const out: Array<StoredEmployee | undefined> = [];
  for (const row of rows) {
    if (!row || isPayrollDemoId(row.id) || row.isDemo) {
      out.push(undefined);
      continue;
    }
    const existing = findExisting(row, list);
    const derivedId = sheetEmpIdFromCode(String(row.code || ""));
    if (isEmployeePurged(existing?.id, row.id, row.code, derivedId)) {
      out.push(undefined);
      continue;
    }
    if (!existing && (isIdTombstoned("erp_employees_v1", row.id) || isIdTombstoned("erp_employees_v1", derivedId))) {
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

/** يسمع الاسم والوظيفة والراتب من صف الشيت على ملف الموظفين ويرفعهم للسحابة */
export async function syncSheetPayrollToEmployees(rows: SheetPayrollEmployeeRow[]): Promise<Array<StoredEmployee | undefined>> {
  const prepared = rows
    .filter((row): row is SheetPayrollEmployeeRow => Boolean(row))
    .map((row) => ({
      ...row,
      name: String(row.name || "").replace(/\s+/g, " ").trim(),
      jobTitle: String(row.jobTitle || "").trim(),
      baseSalary: sheetSalaryOf(row),
    }));
  const out = ensureEmployeesFromPayrollRows(prepared);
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
