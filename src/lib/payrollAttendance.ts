import { DEFAULT_OT_AFTER_HOUR, DEFAULT_SHIFT_HOURS } from "@/lib/attendanceUtils";
import { loadAttendance } from "@/lib/attendanceStorage";
import { DEFAULT_EMPLOYEES, loadEmployees } from "@/lib/employeesStorage";
import { leaveHoursInPeriod, summarizeTimeAllowance } from "@/lib/hrTimeAllowance";
import { loadLeaves } from "@/lib/leavesStorage";
import { loadPayrollIslamSettings } from "@/lib/payrollIslamStorage";
import { getDemoAttendance } from "@/lib/payrollDemoData";
import { DEFAULT_SHIFTS, loadShifts } from "@/lib/shiftsStorage";
import { overtimeFromHours, n as parseNum } from "@/lib/islamPayrollEngine";
import { aggregateDayMetrics, groupAttendanceByDate, hasCheckIn, openSessionOf } from "@/lib/attendanceSessions";
import { isPaidWeeklyOrOfficialRest } from "@/lib/egyptHolidays";
import { loadHrPolicy } from "@/lib/hrPolicyStorage";

export type AttendancePayrollSummary = {
  employeeId: string;
  presentDays: number;
  absenceDays: number;
  delayHours: number;
  delayDays: number;
  earlyLeaveHours: number;
  unpaidLeaveDays: number;
  absenceDelayDays: number;
  actualWorkDays: number;
  overtimeHours: number;
  timeUsedHours: number;
  timeExcessHours: number;
  timeExcessValue: number;
  /** ساعات الأذونات/الراحة المعتمدة في الفترة */
  permissionHours: number;
};

export function attendanceSummaryForPeriod(employeeId: string, periodKey: string): AttendancePayrollSummary {
  const settings = loadPayrollIslamSettings();
  const employees = loadEmployees(DEFAULT_EMPLOYEES);
  const emp = employees.find((e) => e.id === employeeId);
  const shifts = loadShifts(DEFAULT_SHIFTS);
  const shift = shifts.find((s) => s.id === emp?.shiftId);
  const hoursPerDay = Math.max(1, emp?.overtimeShiftHours || settings.delayHoursPerDay || DEFAULT_SHIFT_HOURS);
  const otAfter = emp?.overtimeAfterHour || DEFAULT_OT_AFTER_HOUR;
  const records = [...loadAttendance(), ...getDemoAttendance()].filter(
    (r) => r.employeeId === employeeId && r.date?.startsWith(periodKey),
  );
  let presentDays = 0;
  let absenceDays = 0;
  let delayMinutes = 0;
  let earlyMinutes = 0;
  let overtimeMinutes = 0;
  for (const dayRows of groupAttendanceByDate(records).values()) {
    const punches = dayRows.filter(hasCheckIn);
    if (!punches.length) {
      if (dayRows.some((r) => r.status === "inactive")) absenceDays += 1;
      continue;
    }
    presentDays += 1;
    const dayShift = shifts.find((s) => s.id === punches[0].shiftId) || shift;
    const m = aggregateDayMetrics(punches, dayShift, otAfter);
    delayMinutes += m.delayMin;
    if (!openSessionOf(punches)) {
      earlyMinutes += m.earlyMin;
      overtimeMinutes += m.otMin;
    }
  }
  const leaves = loadLeaves().filter(
    (l) =>
      l.employeeId === employeeId &&
      l.status === "approved" &&
      (l.payType === "unpaid" || l.payType === "deducted") &&
      l.category !== "time_off",
  );
  let unpaidLeaveDays = 0;
  const [y, m] = periodKey.split("-").map(Number);
  const monthStart = new Date(y, m - 1, 1);
  const monthEnd = new Date(y, m, 0);
  for (const l of leaves) {
    const from = new Date(l.from);
    const to = new Date(l.to);
    const start = from > monthStart ? from : monthStart;
    const end = to < monthEnd ? to : monthEnd;
    if (end >= start) {
      const holidays = loadHrPolicy().companyHolidays;
      for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
        const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
        if (!isPaidWeeklyOrOfficialRest(iso, holidays)) unpaidLeaveDays += 1;
      }
    }
  }
  const delayHours = delayMinutes / 60;
  const earlyLeaveHours = earlyMinutes / 60;
  const clockShortHours = delayHours + earlyLeaveHours;
  const leaveShortHours = leaveHoursInPeriod(loadLeaves(), employeeId, periodKey);
  const timeUsedHours = clockShortHours + leaveShortHours;
  const pool = summarizeTimeAllowance(employeeId, periodKey, timeUsedHours);
  const delayDays = pool.excessHours / hoursPerDay;
  const absenceDelayDays = absenceDays + unpaidLeaveDays + delayDays;
  const salary = parseNum(emp?.salary);
  const monthDays = emp?.overtimeMonthDays && emp.overtimeMonthDays > 0 ? emp.overtimeMonthDays : 30;
  const timeExcessValue = overtimeFromHours(salary, pool.excessHours, monthDays, hoursPerDay);
  let actualWorkDays = presentDays;
  if (settings.workDaysMode === "actual") {
    actualWorkDays = Math.max(1, presentDays);
  } else if (settings.workDaysMode === "fixed30") {
    actualWorkDays = 30;
  } else {
    actualWorkDays = settings.workDays || 26;
  }
  return {
    employeeId,
    presentDays,
    absenceDays,
    delayHours,
    delayDays,
    earlyLeaveHours,
    unpaidLeaveDays,
    absenceDelayDays,
    actualWorkDays,
    overtimeHours: overtimeMinutes / 60,
    timeUsedHours,
    timeExcessHours: pool.excessHours,
    timeExcessValue,
    permissionHours: leaveShortHours,
  };
}

export function workingDaysInMonth(periodKey: string): number {
  const [y, m] = periodKey.split("-").map(Number);
  const last = new Date(y, m, 0).getDate();
  const holidays = loadHrPolicy().companyHolidays;
  let days = 0;
  for (let d = 1; d <= last; d++) {
    const iso = `${periodKey}-${String(d).padStart(2, "0")}`;
    if (!isPaidWeeklyOrOfficialRest(iso, holidays)) days += 1;
  }
  return days;
}
