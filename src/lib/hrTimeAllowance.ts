import { markSystemDataActive } from "@/lib/systemDataBackup";
import { isTimeOffLeaveName } from "@/lib/leaveTypesStorage";
import type { LeaveRecord } from "@/lib/leavesStorage";
import { readBusinessRaw, writeBusinessRaw } from "@/lib/erpStore";

const KEY = "erp_hr_time_allowance_v1";

/** رصيد طارئ شهري (ساعات) لا يُخصم من الراتب */
export const MONTHLY_EMERGENCY_HOURS = 6;

export type TimeAllowanceOverride = {
  employeeId: string;
  periodKey: string;
  /** ساعات يضيفها المدير فوق الرصيد (أو يسحب) */
  extraHours: number;
  notes?: string;
};

function loadAll(): TimeAllowanceOverride[] {
  try {
    const raw = readBusinessRaw(KEY);
    if (!raw) return [];
    const p = JSON.parse(raw) as TimeAllowanceOverride[];
    return Array.isArray(p) ? p : [];
  } catch {
    return [];
  }
}

function saveAll(rows: TimeAllowanceOverride[]) {
  if (rows.length > 0) markSystemDataActive();
  void writeBusinessRaw(KEY, JSON.stringify(rows));
}

export function getTimeAllowanceOverride(employeeId: string, periodKey: string): TimeAllowanceOverride | undefined {
  return loadAll().find((r) => r.employeeId === employeeId && r.periodKey === periodKey);
}

export function saveTimeAllowanceOverride(row: TimeAllowanceOverride) {
  const all = loadAll().filter((r) => !(r.employeeId === row.employeeId && r.periodKey === row.periodKey));
  all.push(row);
  saveAll(all);
}

export function monthlyAllowanceHours(employeeId: string, periodKey: string): number {
  const extra = getTimeAllowanceOverride(employeeId, periodKey)?.extraHours || 0;
  return Math.max(0, MONTHLY_EMERGENCY_HOURS + extra);
}

export function leaveHoursInPeriod(leaves: LeaveRecord[], employeeId: string, periodKey: string): number {
  const [y, m] = periodKey.split("-").map(Number);
  const monthStart = new Date(y, m - 1, 1);
  const monthEnd = new Date(y, m, 0);
  let hours = 0;
  for (const l of leaves) {
    if (l.employeeId !== employeeId || l.status !== "approved") continue;
    if (l.category !== "time_off" && !isTimeOffLeaveName(l.type)) continue;
    const from = new Date(l.from);
    const to = new Date(l.to || l.from);
    if (to < monthStart || from > monthEnd) continue;
    if (l.hours && l.hours > 0) {
      hours += l.hours;
      continue;
    }
    const start = from > monthStart ? from : monthStart;
    const end = to < monthEnd ? to : monthEnd;
    const days = Math.max(0, Math.round((end.getTime() - start.getTime()) / 86400000) + 1);
    hours += days * (Number(l.days) > 0 && days > 0 ? (Number(l.days) / Math.max(1, days)) * 11 : 11);
  }
  return hours;
}

export type TimeAllowanceSummary = {
  allowanceHours: number;
  usedHours: number;
  remainingHours: number;
  excessHours: number;
  extraHours: number;
};

export function summarizeTimeAllowance(
  employeeId: string,
  periodKey: string,
  usedHours: number,
): TimeAllowanceSummary {
  const extraHours = getTimeAllowanceOverride(employeeId, periodKey)?.extraHours || 0;
  const allowanceHours = monthlyAllowanceHours(employeeId, periodKey);
  const remainingHours = Math.max(0, allowanceHours - usedHours);
  const excessHours = Math.max(0, usedHours - allowanceHours);
  return { allowanceHours, usedHours, remainingHours, excessHours, extraHours };
}
