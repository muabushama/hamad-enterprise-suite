import type { StoredEmployee } from "@/lib/employeesStorage";
import { isTimeOffLeaveName } from "@/lib/leaveTypesStorage";
import type { LeaveRecord } from "@/lib/leavesStorage";

/** السقف السنوي الافتراضي عند إضافة موظف */
export const DEFAULT_ANNUAL_LEAVE_DAYS = 15;
/** يوم وربع عن كل شهر من السنة أو من التعيين */
export const MONTHLY_LEAVE_ACCRUAL = 1.25;

export function completeMonthsFromJoin(joinDate: string, asOf: Date = new Date()): number {
  if (!joinDate) return 0;
  const join = new Date(joinDate);
  if (Number.isNaN(join.getTime())) return 0;
  let months = (asOf.getFullYear() - join.getFullYear()) * 12 + (asOf.getMonth() - join.getMonth());
  if (asOf.getDate() < join.getDate()) months -= 1;
  return Math.max(0, months);
}

/** شهور السنة الحالية منذ 1 يناير أو تاريخ التعيين إن كان أحدث، وتشمل الشهر الجاري */
export function monthsElapsedThisYear(joinDate: string, asOf: Date = new Date()): number {
  const yearStart = new Date(asOf.getFullYear(), 0, 1);
  const join = joinDate ? new Date(joinDate) : yearStart;
  const start =
    !joinDate || Number.isNaN(join.getTime()) || join < yearStart ? yearStart : join;
  let months = (asOf.getFullYear() - start.getFullYear()) * 12 + (asOf.getMonth() - start.getMonth()) + 1;
  if (asOf.getDate() < start.getDate()) months -= 1;
  return Math.max(0, months);
}

export function countsTowardAnnualLeave(leave: LeaveRecord): boolean {
  if (leave.status !== "approved") return false;
  if (leave.category === "time_off" || isTimeOffLeaveName(leave.type)) return false;
  const t = (leave.type || "").trim();
  if (t === "مرضية" || t === "بدون راتب" || t === "عمل" || t === "موسمية") return false;
  if (leave.payType === "unpaid" || leave.payType === "deducted") return false;
  return true;
}

export type LeaveBalance = {
  opening: number;
  monthsServed: number;
  accrued: number;
  earned: number;
  used: number;
  remaining: number;
};

export function computeLeaveBalance(
  emp: Pick<StoredEmployee, "annualLeaveDays" | "joinDate">,
  leaves: LeaveRecord[],
  employeeId: string,
  asOf: Date = new Date(),
): LeaveBalance {
  const opening = Math.max(0, Number(emp.annualLeaveDays ?? DEFAULT_ANNUAL_LEAVE_DAYS) || 0);
  const monthsServed = monthsElapsedThisYear(emp.joinDate || "", asOf);
  const accrued = monthsServed * MONTHLY_LEAVE_ACCRUAL;
  const earned = Math.min(opening, accrued);
  const used = leaves
    .filter((l) => l.employeeId === employeeId && countsTowardAnnualLeave(l))
    .reduce((s, l) => s + (Number(l.days) || 0), 0);
  return {
    opening,
    monthsServed,
    accrued,
    earned,
    used,
    remaining: Math.max(0, earned - used),
  };
}
