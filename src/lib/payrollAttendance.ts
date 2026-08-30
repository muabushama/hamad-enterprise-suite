import { loadAttendance } from "@/lib/attendanceStorage";
import { loadLeaves } from "@/lib/leavesStorage";
import { loadPayrollIslamSettings } from "@/lib/payrollIslamStorage";
import { getDemoAttendance } from "@/lib/payrollDemoData";

export type AttendancePayrollSummary = {
  employeeId: string;
  presentDays: number;
  absenceDays: number;
  delayHours: number;
  delayDays: number;
  unpaidLeaveDays: number;
  absenceDelayDays: number;
  actualWorkDays: number;
};

function minutesLate(checkIn: string, official = "08:00"): number {
  if (!checkIn || checkIn === "-") return 0;
  const parse = (s: string) => {
    const [h, m] = s.split(":").map(Number);
    return (h || 0) * 60 + (m || 0);
  };
  return Math.max(0, parse(checkIn) - parse(official));
}

export function attendanceSummaryForPeriod(employeeId: string, periodKey: string): AttendancePayrollSummary {
  const settings = loadPayrollIslamSettings();
  const hoursPerDay = Math.max(1, settings.delayHoursPerDay || 8);
  const records = [...loadAttendance(), ...getDemoAttendance()].filter((r) => r.employeeId === employeeId && r.date?.startsWith(periodKey));
  let presentDays = 0;
  let absenceDays = 0;
  let delayMinutes = 0;
  for (const r of records) {
    const missing = !r.checkIn || r.checkIn === "-" || r.status === "inactive";
    if (missing) {
      absenceDays += 1;
      continue;
    }
    presentDays += 1;
    delayMinutes += minutesLate(r.checkIn);
  }
  const leaves = loadLeaves().filter(
    (l) =>
      l.employeeId === employeeId &&
      l.status === "approved" &&
      (l.payType === "unpaid" || l.payType === "deducted"),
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
      unpaidLeaveDays += Math.round((end.getTime() - start.getTime()) / 86400000) + 1;
    }
  }
  const delayHours = delayMinutes / 60;
  const delayDays = delayHours / hoursPerDay;
  const absenceDelayDays = absenceDays + unpaidLeaveDays + delayDays;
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
    unpaidLeaveDays,
    absenceDelayDays,
    actualWorkDays,
  };
}

export function workingDaysInMonth(periodKey: string): number {
  const [y, m] = periodKey.split("-").map(Number);
  const last = new Date(y, m, 0).getDate();
  let days = 0;
  for (let d = 1; d <= last; d++) {
    const wd = new Date(y, m - 1, d).getDay();
    if (wd !== 5) days += 1;
  }
  return days;
}
