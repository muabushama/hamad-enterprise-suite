import { localIsoDate } from "@/lib/attendanceUtils";
import { normalizeLoginId } from "@/lib/demoAuth";
import { employeeMatchesPayrollCode } from "@/lib/payrollRowMatch";
import type { StoredAttendanceRow } from "@/lib/attendanceStorage";
import type { StoredEmployee } from "@/lib/employeesStorage";

export function normalizePersonName(name?: string) {
  return String(name || "")
    .replace(/[\u064B-\u0652\u0670]/g, "")
    .replace(/[إأآٱ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/\s+/g, " ")
    .trim();
}

export function punchActorId(id?: string) {
  return normalizeLoginId(String(id || "")).replace(/^usr:/, "");
}

export function parseLocalDay(iso?: string): Date | null {
  const raw = String(iso || "").slice(0, 10);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0, 0);
}

export function punchCalendarDates(row: Pick<StoredAttendanceRow, "date" | "checkInAt">): string[] {
  const dates = new Set<string>();
  const stored = String(row.date || "").slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(stored)) dates.add(stored);
  if (row.checkInAt) {
    const at = new Date(row.checkInAt);
    if (!Number.isNaN(at.getTime())) dates.add(localIsoDate(at));
  }
  return [...dates];
}

export function isPunchOnDay(row: Pick<StoredAttendanceRow, "date" | "checkInAt">, dayIso: string): boolean {
  const day = dayIso.slice(0, 10);
  const dates = punchCalendarDates(row);
  if (dates.includes(day)) return true;
  const localToday = localIsoDate();
  const utcToday = new Date().toISOString().slice(0, 10);
  return day === localToday && utcToday !== localToday && dates.includes(utcToday);
}

export function attendanceBelongsToEmployee(
  row: Pick<StoredAttendanceRow, "employeeId" | "name">,
  emp: StoredEmployee | undefined,
  employeeId: string,
): boolean {
  if (row.employeeId && row.employeeId === employeeId) return true;
  if (!emp) return false;
  const actor = punchActorId(row.employeeId);
  const aliases = [emp.id, emp.loginEmail, emp.salaryCode].map((v) => punchActorId(v)).filter(Boolean);
  if (actor && aliases.includes(actor)) return true;
  if (row.employeeId && employeeMatchesPayrollCode(emp, row.employeeId)) return true;
  if (actor && employeeMatchesPayrollCode(emp, actor)) return true;
  const rowName = normalizePersonName(row.name);
  return Boolean(rowName && rowName === normalizePersonName(emp.name));
}

export function ownerEmployeeId(row: Pick<StoredAttendanceRow, "employeeId" | "name">, employees: StoredEmployee[]): string {
  const exact = employees.find((e) => e.id === row.employeeId);
  if (exact) return exact.id;
  const alias = employees.find((e) => attendanceBelongsToEmployee(row, e, e.id));
  if (alias) return alias.id;
  return row.employeeId || "";
}
