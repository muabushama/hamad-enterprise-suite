import { hashAccountPassword, matchesAccountPassword, normalizeLoginId, type DemoSession } from "@/lib/demoAuth";
import { DEFAULT_EMPLOYEES, loadEmployees, type StoredEmployee } from "@/lib/employeesStorage";
import { employeeMatchesPayrollCode } from "@/lib/payrollRowMatch";
import { readBusinessRaw, writeBusinessRaw } from "@/lib/erpStore";

const KEY = "erp_portal_logins_v1";

export type PortalLogin = {
  employeeId: string;
  employeeName: string;
  loginEmail: string;
  loginPasswordHash: string;
};

export { normalizeLoginId };

export function loadPortalLogins(): PortalLogin[] {
  try {
    const raw = readBusinessRaw(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as PortalLogin[];
    return Array.isArray(parsed) ? parsed.filter((x) => x?.employeeId && x.loginEmail && x.loginPasswordHash) : [];
  } catch {
    return [];
  }
}

export function savePortalLogins(rows: PortalLogin[]): boolean {
  try {
    void writeBusinessRaw(KEY, JSON.stringify(rows));
    return true;
  } catch {
    return false;
  }
}

export function upsertPortalLogin(row: PortalLogin): boolean {
  const email = normalizeLoginId(row.loginEmail);
  const next = loadPortalLogins().filter(
    (x) => x.employeeId !== row.employeeId && normalizeLoginId(x.loginEmail) !== email,
  );
  next.unshift({ ...row, loginEmail: email });
  return savePortalLogins(next);
}

export function removePortalLogin(employeeId: string) {
  savePortalLogins(loadPortalLogins().filter((x) => x.employeeId !== employeeId));
}

export function syncPortalLoginFromEmployee(emp: StoredEmployee, hash?: string) {
  const loginEmail = normalizeLoginId(emp.loginEmail || "");
  const loginPasswordHash = hash || emp.loginPasswordHash || "";
  if (!loginEmail || !loginPasswordHash) return;
  upsertPortalLogin({
    employeeId: emp.id,
    employeeName: emp.name,
    loginEmail,
    loginPasswordHash,
  });
}

export async function tryPortalEmployeeLogin(email: string, password: string): Promise<DemoSession | null> {
  const needle = normalizeLoginId(email);
  if (!needle || !password) return null;
  const rows = loadPortalLogins();
  const hit = rows.find(
    (x) =>
      normalizeLoginId(x.loginEmail) === needle ||
      normalizeLoginId(x.employeeId) === needle ||
      employeeMatchesPayrollCode({ id: x.employeeId }, email),
  );
  const employees = loadEmployees(DEFAULT_EMPLOYEES);
  const emp =
    employees.find((x) => normalizeLoginId(x.loginEmail || "") === needle) ||
    employees.find((x) => normalizeLoginId(x.id) === needle || employeeMatchesPayrollCode(x, email));
  const resolved = hit
    ? {
        employeeId: hit.employeeId,
        employeeName: hit.employeeName,
        loginEmail: hit.loginEmail,
        loginPasswordHash: hit.loginPasswordHash,
      }
    : emp?.loginPasswordHash
      ? {
          employeeId: emp.id,
          employeeName: emp.name,
          loginEmail: emp.loginEmail || emp.id,
          loginPasswordHash: emp.loginPasswordHash,
        }
      : null;
  if (!resolved) return null;
  if (!(await matchesAccountPassword(password, { loginPasswordHash: resolved.loginPasswordHash }))) return null;
  return {
    email: resolved.loginEmail,
    mode: "employee",
    employeeId: resolved.employeeId,
    employeeName: resolved.employeeName,
  };
}

export function hydratePortalLoginsFromEmployees(employees: StoredEmployee[]) {
  const current = loadPortalLogins();
  const byId = new Map(current.map((row) => [row.employeeId, row]));
  for (const emp of employees) {
    const loginEmail = normalizeLoginId(emp.loginEmail || "");
    const loginPasswordHash = emp.loginPasswordHash || "";
    if (!loginEmail || !loginPasswordHash) continue;
    byId.set(emp.id, {
      employeeId: emp.id,
      employeeName: emp.name,
      loginEmail,
      loginPasswordHash,
    });
  }
  const next = [...byId.values()];
  if (JSON.stringify(next) === JSON.stringify(current)) return;
  savePortalLogins(next);
}

export function hasLocalEmployeeIdentity(email: string, employees: StoredEmployee[]): boolean {
  const needle = normalizeLoginId(email);
  if (!needle) return false;
  if (loadPortalLogins().some((x) => normalizeLoginId(x.loginEmail) === needle || normalizeLoginId(x.employeeId) === needle)) {
    return true;
  }
  return employees.some(
    (x) =>
      normalizeLoginId(x.loginEmail || "") === needle ||
      normalizeLoginId(x.id) === needle ||
      employeeMatchesPayrollCode(x, email),
  );
}

export async function hashPortalPassword(password: string) {
  return hashAccountPassword(password);
}
