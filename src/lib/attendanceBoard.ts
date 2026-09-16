import { eachDayOfInterval, endOfWeek, isSameDay, isSameMonth, isSameWeek, isValid, parseISO, startOfWeek } from "date-fns";
import {
  dayTimeMetrics,
  delayMinutes,
  DEFAULT_OT_AFTER_HOUR,
  DEFAULT_SHIFT_START,
  shiftDurationMinutes,
  shiftHours as shiftHoursOf,
  type DayTimeMetrics,
} from "@/lib/attendanceUtils";
import { workingDaysInMonth } from "@/lib/payrollAttendance";
import { leaveHoursInPeriod, summarizeTimeAllowance, type TimeAllowanceSummary } from "@/lib/hrTimeAllowance";
import { loadLeaves } from "@/lib/leavesStorage";
import type { StoredAttendanceRow } from "@/lib/attendanceStorage";
import type { StoredEmployee } from "@/lib/employeesStorage";
import type { WorkShift } from "@/lib/shiftsStorage";
import { isOnBreak } from "@/lib/attendanceBreaks";
import {
  aggregateDayMetrics,
  groupAttendanceByDate,
  hasCheckIn,
  hasCheckOut,
  openSessionOf,
  toPunchSessionViews,
  sortSessions,
  type PunchSessionView,
} from "@/lib/attendanceSessions";

export type TodayAttendanceStatus = "present" | "late" | "absent" | "break";

export type EmployeeAttendanceSummary = {
  employeeId: string;
  name: string;
  department: string;
  shiftName: string;
  shiftHours: number;
  shiftWindow: string;
  attendPct: number;
  notes: string;
  todayCheckIn: string;
  todayCheckOut: string;
  todayLocation: string;
  todayCheckOutLocation: string;
  todayNetMin: number;
  todayDelayMin: number;
  todayEarlyMin: number;
  weekNetMin: number;
  monthNetMin: number;
  weekDelayMin: number;
  monthDelayMin: number;
  weekEarlyMin: number;
  monthEarlyMin: number;
  weekOtMin: number;
  monthOtMin: number;
  weekExpectedMin: number;
  monthExpectedMin: number;
  todayStatus: TodayAttendanceStatus;
  todayBreaks: StoredAttendanceRow["breaks"];
  todaySessions: PunchSessionView[];
  onBreak: boolean;
  pool: TimeAllowanceSummary;
};

export function workingDaysInWeek(weekDate: Date): number {
  const days = eachDayOfInterval({
    start: startOfWeek(weekDate, { weekStartsOn: 6 }),
    end: endOfWeek(weekDate, { weekStartsOn: 6 }),
  });
  return days.filter((d) => d.getDay() !== 5).length;
}

export function formatShiftWindow(shift?: WorkShift | null): string {
  if (!shift) return "السبت – الخميس";
  const range = `${shift.startTime} – ${shift.endTime}`;
  if (shift.split && shift.startTime2 && shift.endTime2) {
    return `السبت – الخميس · ${range} / ${shift.startTime2} – ${shift.endTime2}`;
  }
  return `السبت – الخميس · ${range}`;
}

export function attendanceMetricsFor(
  r: StoredAttendanceRow,
  employees: StoredEmployee[],
  shifts: WorkShift[],
): DayTimeMetrics {
  const emp = employees.find((e) => e.id === r.employeeId);
  const otAfter = emp?.overtimeAfterHour || DEFAULT_OT_AFTER_HOUR;
  const shift = resolveShift(r.employeeId, employees, shifts, r);
  const hasIn = r.checkIn && r.checkIn !== "-";
  const hasOut = r.checkOut && r.checkOut !== "-";
  if (!hasIn) {
    return dayTimeMetrics("-", "-", shift, otAfter);
  }
  if (!hasOut) {
    const delayMin = delayMinutes(r.checkIn, shift?.startTime || DEFAULT_SHIFT_START);
    return {
      netMin: 0,
      delayMin,
      earlyMin: 0,
      otMin: 0,
      combinedShortMin: delayMin,
      hours: 0,
      portion: 0,
    };
  }
  return dayTimeMetrics(r.checkIn, r.checkOut, shift, otAfter);
}

/**
 * أيام العمل المنقضية في الشهر حتى تاريخه (الجمعة عطلة).
 * القسمة على "أيام لها سجلات" كانت تعطي 100% لموظف حضر يومين فقط.
 */
function workingDaysElapsed(monthDate: Date, todayIso: string): number {
  const year = monthDate.getFullYear();
  const month = monthDate.getMonth();
  const monthEnd = new Date(year, month + 1, 0);
  const today = parseISO(todayIso);
  const last = isValid(today) && today < monthEnd ? today : monthEnd;
  let days = 0;
  for (let d = new Date(year, month, 1); d <= last; d.setDate(d.getDate() + 1)) {
    if (d.getDay() !== 5) days += 1;
  }
  return days;
}

function resolveShift(
  eid: string,
  employees: StoredEmployee[],
  shifts: WorkShift[],
  row?: StoredAttendanceRow,
) {
  const emp = employees.find((e) => e.id === eid);
  return shifts.find((s) => s.id === (row?.shiftId || emp?.shiftId));
}

function sumRows(
  list: StoredAttendanceRow[],
  employees: StoredEmployee[],
  shifts: WorkShift[],
) {
  const t = { net: 0, delay: 0, early: 0, ot: 0, combined: 0 };
  for (const dayRows of groupAttendanceByDate(list).values()) {
    const sample = dayRows.find(hasCheckIn) ?? dayRows[0];
    if (!sample || !hasCheckIn(sample)) continue;
    const emp = employees.find((e) => e.id === sample.employeeId);
    const shift = resolveShift(sample.employeeId, employees, shifts, sample);
    const m = aggregateDayMetrics(dayRows, shift, emp?.overtimeAfterHour || DEFAULT_OT_AFTER_HOUR);
    t.net += m.netMin;
    t.delay += m.delayMin;
    t.early += m.earlyMin;
    t.ot += m.otMin;
    t.combined += m.combinedShortMin;
  }
  return t;
}

export function buildAttendanceSummaries(opts: {
  employees: StoredEmployee[];
  shifts: WorkShift[];
  attendance: StoredAttendanceRow[];
  weekDate: Date;
  monthDate: Date;
  monthRef: string;
  todayIso: string;
  employeeIds?: string[];
}): EmployeeAttendanceSummary[] {
  const { employees, shifts, attendance, weekDate, monthDate, monthRef, todayIso, employeeIds } = opts;
  const leaves = loadLeaves();
  const fromEmployees = employees.filter((e) => e.status !== "inactive").map((e) => e.id);
  const fromRecords = [...new Set(attendance.map((a) => a.employeeId).filter(Boolean))];
  const ids = employeeIds ?? [...new Set([...fromEmployees, ...fromRecords])];

  return ids.map((eid) => {
    const emp = employees.find((e) => e.id === eid);
    const rows = attendance.filter((a) => a.employeeId === eid);
    const name = emp?.name || rows[0]?.name || eid;
    // تاريخ فارغ أو تالف يُنتج Invalid Date ويُخرج السجل من كل الفترات بصمت
    const dated = rows
      .map((r) => ({ row: r, at: parseISO(r.date ?? "") }))
      .filter((x) => isValid(x.at));
    const todayAt = parseISO(todayIso);
    const inToday = dated.filter((x) => isSameDay(x.at, todayAt)).map((x) => x.row);
    const inWeek = dated.filter((x) => isSameWeek(x.at, weekDate, { weekStartsOn: 6 })).map((x) => x.row);
    const inMonth = dated.filter((x) => isSameMonth(x.at, monthDate)).map((x) => x.row);
    const weekT = sumRows(inWeek, employees, shifts);
    const monthT = sumRows(inMonth, employees, shifts);
    const usedHours = monthT.combined / 60 + leaveHoursInPeriod(leaves, eid, monthRef);
    const pool = summarizeTimeAllowance(eid, monthRef, usedHours);
    const shift = resolveShift(eid, employees, shifts);
    const shiftHrs = shiftHoursOf(shift) || emp?.overtimeShiftHours || 11;
    const dayMin = shiftDurationMinutes(shift);
    const monthDates = [...groupAttendanceByDate(inMonth).entries()];
    const presentMonth = monthDates.filter(([, dayRows]) => dayRows.some(hasCheckIn)).length;
    const monthDays = workingDaysElapsed(monthDate, todayIso);
    const attendPct = monthDays > 0 ? Math.min(100, Math.round((presentMonth / monthDays) * 100)) : 0;
    const notes = rows
      .map((r) => r.notes?.trim())
      .filter(Boolean)
      .slice(0, 2)
      .join("؛ ");
    const todayPunches = sortSessions(inToday.filter(hasCheckIn));
    const todayRow = openSessionOf(inToday) ?? todayPunches[todayPunches.length - 1];
    const todayMetrics = aggregateDayMetrics(inToday, shift, emp?.overtimeAfterHour || DEFAULT_OT_AFTER_HOUR);
    const hasIn = inToday.some(hasCheckIn);
    const todayDelay = todayMetrics.delayMin;
    const todayStatus: TodayAttendanceStatus = !hasIn ? "absent" : todayDelay > 0 ? "late" : "present";
    const currentOpen = openSessionOf(inToday);

    return {
      employeeId: eid,
      name,
      department: emp?.department || rows[0]?.department || "",
      shiftName: shift?.name || rows.find((r) => r.shiftName)?.shiftName || "—",
      shiftHours: shiftHrs,
      shiftWindow: formatShiftWindow(shift),
      attendPct,
      notes: notes || "—",
      todayCheckIn: todayRow && hasCheckIn(todayRow) ? todayRow.checkIn : "",
      todayCheckOut: todayRow && hasCheckOut(todayRow) ? todayRow.checkOut : "",
      todayLocation: todayRow?.workLocationName || todayRow?.checkInLocation || "",
      todayCheckOutLocation: todayRow?.checkOutLocation || "",
      todayNetMin: todayMetrics.netMin,
      todayDelayMin: todayDelay,
      todayEarlyMin: todayMetrics.earlyMin,
      weekNetMin: weekT.net,
      monthNetMin: monthT.net,
      weekDelayMin: weekT.delay,
      monthDelayMin: monthT.delay,
      weekEarlyMin: weekT.early,
      monthEarlyMin: monthT.early,
      weekOtMin: weekT.ot,
      monthOtMin: monthT.ot,
      weekExpectedMin: workingDaysInWeek(weekDate) * dayMin,
      monthExpectedMin: workingDaysInMonth(monthRef) * dayMin,
      todayStatus,
      todayBreaks: currentOpen?.breaks ?? todayRow?.breaks,
      todaySessions: toPunchSessionViews(inToday),
      onBreak: Boolean(currentOpen && isOnBreak(currentOpen.breaks)),
      pool,
    };
  });
}

export function todayAttendanceCounts(rows: EmployeeAttendanceSummary[]) {
  const present = rows.filter((r) => r.todayStatus !== "absent");
  const late = rows.filter((r) => r.todayStatus === "late" || r.todaySessions.some((s) => s.checkIn && !s.checkOut));
  const absent = rows.filter((r) => r.todayStatus === "absent");
  const onBreak = rows.filter((r) => r.onBreak);
  return {
    present,
    late,
    absent,
    onBreak,
    presentCount: present.length,
    lateCount: late.length,
    absentCount: absent.length,
    onBreakCount: onBreak.length,
    workforce: rows.length,
  };
}
