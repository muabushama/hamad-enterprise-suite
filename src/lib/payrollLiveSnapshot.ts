import { DEFAULT_EMPLOYEES, loadEmployees, type StoredEmployee } from "@/lib/employeesStorage";
import { isPayrollDemoId } from "@/lib/payrollDemoData";
import {
  employeeMatchesPayrollCode,
  normalizePayrollCode,
  payrollCodeAliases,
  payrollRowMatchesEmployee,
} from "@/lib/payrollRowMatch";
import type { PayrollStoredRow } from "@/lib/payrollStorage";
import { ensureEmployeesFromPayrollRows } from "@/lib/payrollEmployeeEnsure";
import { compactLiveSnapshotsValue, isQuotaExceededError, reclaimLocalStorageSpace, warnQuotaOnce } from "@/lib/localStorageQuota";
import { readBusinessRaw, writeBusinessRaw } from "@/lib/erpStore";

export const PAYROLL_LIVE_SNAPSHOT_KEY = "erp_payroll_live_employees_v1";

export type PayrollLiveSnapshot = {
  id: string;
  employeeId: string;
  periodKey: string;
  updatedAtMs: number;
  row: PayrollStoredRow;
};

type LiveStoreV2 = {
  v: 2;
  items: Array<{
    employeeId: string;
    periodKey: string;
    aliases: string[];
    updatedAtMs: number;
    row: PayrollStoredRow;
  }>;
};

function loadStore(): LiveStoreV2 {
  try {
    const raw = readBusinessRaw(PAYROLL_LIVE_SNAPSHOT_KEY);
    if (!raw) return { v: 2, items: [] };
    const compacted = compactLiveSnapshotsValue(raw);
    const parsed = JSON.parse(compacted) as LiveStoreV2;
    if (parsed?.v === 2 && Array.isArray(parsed.items)) return parsed;
  } catch {
    /* ignore */
  }
  return { v: 2, items: [] };
}

function writeStore(store: LiveStoreV2) {
  const payload = compactLiveSnapshotsValue(JSON.stringify(store));
  try {
    void writeBusinessRaw(PAYROLL_LIVE_SNAPSHOT_KEY, payload);
  } catch (error) {
    if (!isQuotaExceededError(error)) throw error;
    warnQuotaOnce(PAYROLL_LIVE_SNAPSHOT_KEY, error);
    reclaimLocalStorageSpace();
    try {
      void writeBusinessRaw(PAYROLL_LIVE_SNAPSHOT_KEY, payload);
    } catch (retry) {
      warnQuotaOnce(PAYROLL_LIVE_SNAPSHOT_KEY, retry);
    }
  }
}

function namesEqual(left?: string | null, right?: string | null) {
  const a = String(left || "").replace(/\s+/g, " ").trim();
  const b = String(right || "").replace(/\s+/g, " ").trim();
  return Boolean(a && b && a === b);
}

function snapshotKeysFor(row: Pick<PayrollStoredRow, "id" | "code">, emp?: StoredEmployee): string[] {
  const keys = new Set<string>();
  if (emp?.id) keys.add(emp.id);
  const code = String(row.code || "").trim();
  if (code) {
    keys.add(code);
    const empNum = normalizePayrollCode(code).match(/^emp-(\d+)$/i);
    if (empNum) keys.add(`EMP-${empNum[1].padStart(3, "0")}`);
  }
  for (const alias of payrollCodeAliases(row.code)) {
    if (alias.startsWith("emp-")) {
      const n = alias.slice(4);
      keys.add(`EMP-${n.padStart(3, "0")}`);
    }
  }
  return [...keys];
}

function findEmployeeForRow(row: Pick<PayrollStoredRow, "id" | "code" | "name">): StoredEmployee | undefined {
  const list = loadEmployees(DEFAULT_EMPLOYEES);
  const byId = list.find((emp) => emp.id === row.id || employeeMatchesPayrollCode(emp, row.id));
  if (byId) return byId;
  const byCode = list.filter((emp) => employeeMatchesPayrollCode(emp, row.code));
  if (byCode.length === 1) return byCode[0];
  const name = String(row.name || "").replace(/\s+/g, " ").trim();
  if (name) {
    const named = byCode.filter((emp) => namesEqual(emp.name, name));
    if (named.length === 1) return named[0];
    const uniqueName = list.filter((emp) => namesEqual(emp.name, name));
    if (uniqueName.length === 1) return uniqueName[0];
  }
  return byCode[0];
}

/** يكتب آخر أرقام الشيت لحساب الموظف فورًا — نسخة واحدة لكل موظف مش نسخة لكل alias */
export function dropPayrollLiveSnapshots(employee: { id: string; salaryCode?: string }) {
  if (typeof localStorage === "undefined" || !employee.id) return;
  const keys = new Set([employee.id, String(employee.salaryCode || "").trim()].filter(Boolean));
  const store = loadStore();
  const items = store.items.filter((item) => {
    if (keys.has(item.employeeId)) return false;
    if (item.aliases.some((alias) => keys.has(alias))) return false;
    return true;
  });
  if (items.length === store.items.length) return;
  writeStore({ v: 2, items });
}

export function publishPayrollLiveSnapshots(rows: PayrollStoredRow[], periodKey: string) {
  if (typeof localStorage === "undefined" || !periodKey) return;
  const store = loadStore();
  const now = Date.now();
  ensureEmployeesFromPayrollRows(rows);
  const byKey = new Map(store.items.filter((item) => item.periodKey !== periodKey).map((item) => [`${item.periodKey}:${item.employeeId}`, item]));
  for (const row of rows) {
    if (!row || isPayrollDemoId(row.id) || row.isDemo) continue;
    const emp = findEmployeeForRow(row);
    if (emp && isPayrollDemoId(emp.id)) continue;
    const aliases = snapshotKeysFor(row, emp);
    if (!aliases.length) continue;
    const employeeId = emp?.id || aliases[0];
    byKey.set(`${periodKey}:${employeeId}`, {
      employeeId,
      periodKey,
      aliases: [...new Set([employeeId, ...aliases])],
      updatedAtMs: now,
      row,
    });
  }
  writeStore({ v: 2, items: [...byKey.values()] });
}

export function loadPayrollLiveSnapshot(employeeId: string, periodKey: string): PayrollStoredRow | undefined {
  if (!employeeId || !periodKey) return undefined;
  const items = loadStore().items.filter((item) => item.periodKey === periodKey);
  const direct = items.find((item) => item.employeeId === employeeId || item.aliases.includes(employeeId));
  if (direct?.row) return direct.row;
  const emp =
    loadEmployees(DEFAULT_EMPLOYEES).find((item) => item.id === employeeId) ||
    loadEmployees(DEFAULT_EMPLOYEES).find((item) => employeeMatchesPayrollCode(item, employeeId));
  if (emp) {
    const byEmp = items.find((item) => item.employeeId === emp.id || item.aliases.includes(emp.id));
    if (byEmp?.row) return byEmp.row;
    const matched = items.find((item) => payrollRowMatchesEmployee(item.row, emp));
    if (matched?.row) return matched.row;
  }
  const byCode = items.find((item) => employeeMatchesPayrollCode({ id: employeeId, salaryCode: emp?.salaryCode }, item.row.code));
  return byCode?.row;
}
