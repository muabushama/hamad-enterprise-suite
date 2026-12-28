import { loadHrPolicy } from "@/lib/hrPolicyStorage";
import { isPermissionLeaveName } from "@/lib/leaveTypesStorage";
import {
  hoursBetweenTimes,
  leaveIdEq,
  loadLeaves,
  minutesFromClock,
  persistLeaves,
  type LeaveRecord,
} from "@/lib/leavesStorage";

export const DEFAULT_WEEKLY_PERMISSION_HOURS = 6;

export function weekStartSaturday(isoDate: string): string {
  const d = new Date(`${isoDate.slice(0, 10)}T12:00:00`);
  if (Number.isNaN(d.getTime())) return isoDate.slice(0, 10);
  const day = d.getDay();
  const delta = (day + 1) % 7;
  d.setDate(d.getDate() - delta);
  return d.toISOString().slice(0, 10);
}

export function weekEndFriday(weekStart: string): string {
  const d = new Date(`${weekStart.slice(0, 10)}T12:00:00`);
  d.setDate(d.getDate() + 6);
  return d.toISOString().slice(0, 10);
}

export function permissionHoursCharged(row: LeaveRecord): number {
  if (typeof row.usedHours === "number" && row.usedHours >= 0) return row.usedHours;
  const requested = row.requestedHours ?? row.hours ?? 0;
  return Math.max(0, requested - (row.returnedHours || 0));
}

export function isCountablePermission(row: LeaveRecord): boolean {
  if (row.status === "rejected") return false;
  return row.category === "time_off" || isPermissionLeaveName(row.type);
}

export function permissionHoursInWeek(
  leaves: LeaveRecord[],
  employeeId: string,
  asOfDate: string,
  ignoreId?: LeaveRecord["id"],
): number {
  const start = weekStartSaturday(asOfDate);
  const end = weekEndFriday(start);
  let hours = 0;
  for (const row of leaves) {
    if (row.employeeId !== employeeId) continue;
    if (!isCountablePermission(row)) continue;
    if (row.status !== "approved" && row.status !== "pending") continue;
    if (ignoreId != null && leaveIdEq(row.id, ignoreId)) continue;
    const from = (row.from || "").slice(0, 10);
    if (!from || from < start || from > end) continue;
    hours += permissionHoursCharged(row);
  }
  return hours;
}

export type WeeklyPermissionSummary = {
  allowanceHours: number;
  usedHours: number;
  remainingHours: number;
  weekStart: string;
  weekEnd: string;
};

export function summarizeWeeklyPermission(
  employeeId: string,
  asOfDate: string,
  leaves: LeaveRecord[] = loadLeaves(),
  ignoreId?: LeaveRecord["id"],
): WeeklyPermissionSummary {
  const allowanceHours = loadHrPolicy().weeklyPermissionHours || DEFAULT_WEEKLY_PERMISSION_HOURS;
  const weekStart = weekStartSaturday(asOfDate);
  const usedHours = permissionHoursInWeek(leaves, employeeId, asOfDate, ignoreId);
  return {
    allowanceHours,
    usedHours,
    remainingHours: Math.max(0, allowanceHours - usedHours),
    weekStart,
    weekEnd: weekEndFriday(weekStart),
  };
}

export function canRequestPermissionHours(
  employeeId: string,
  asOfDate: string,
  hours: number,
  leaves: LeaveRecord[] = loadLeaves(),
  ignoreId?: LeaveRecord["id"],
): { ok: boolean; remainingHours: number; summary: WeeklyPermissionSummary } {
  const summary = summarizeWeeklyPermission(employeeId, asOfDate, leaves, ignoreId);
  const ok = hours <= summary.remainingHours + 1e-9;
  return { ok, remainingHours: summary.remainingHours, summary };
}

export function applyUnusedPermissionReturn(
  employeeId: string,
  date: string,
  clock: string,
): LeaveRecord | null {
  const day = date.slice(0, 10);
  const leaves = loadLeaves();
  const match = leaves.find((row) => {
    if (row.employeeId !== employeeId || row.status !== "approved") return false;
    if (!isPermissionLeaveName(row.type) && row.category !== "time_off") return false;
    if ((row.from || "").slice(0, 10) !== day) return false;
    if (!row.fromTime || !row.toTime) return false;
    if (typeof row.usedHours === "number") return false;
    return true;
  });
  if (!match) return null;
  const start = minutesFromClock(match.fromTime);
  const end = minutesFromClock(match.toTime);
  const punch = minutesFromClock(clock);
  if (start == null || end == null || punch == null) return null;
  if (punch >= end) return null;
  const requested = match.requestedHours ?? match.hours ?? hoursBetweenTimes(match.fromTime || "", match.toTime || "");
  const used = punch <= start ? 0 : (punch - start) / 60;
  const usedHours = Math.min(requested, Math.max(0, Math.round(used * 100) / 100));
  const returnedHours = Math.max(0, Math.round((requested - usedHours) * 100) / 100);
  if (returnedHours <= 0) return null;
  const next: LeaveRecord = {
    ...match,
    usedHours,
    returnedHours,
    hours: usedHours,
  };
  persistLeaves(leaves.map((row) => (leaveIdEq(row.id, match.id) ? next : row)));
  return next;
}
