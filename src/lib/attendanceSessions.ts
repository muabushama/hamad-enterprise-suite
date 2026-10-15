import { newAttendanceId, type StoredAttendanceRow } from "@/lib/attendanceStorage";
import {
  applyDailyLunchBreak,
  DEFAULT_OT_AFTER_HOUR,
  DEFAULT_SHIFT_END,
  DEFAULT_SHIFT_START,
  delayMinutes,
  earlyLeaveMinutes,
  netWorkMinutes,
  parseTimeToMinutes,
  shiftHours,
  shiftPortion,
  type DayTimeMetrics,
  type ShiftTimes,
} from "@/lib/attendanceUtils";

export function hasCheckIn(row?: StoredAttendanceRow | null): boolean {
  return Boolean(row?.checkIn && row.checkIn !== "-");
}

export function hasCheckOut(row?: StoredAttendanceRow | null): boolean {
  return Boolean(row?.checkOut && row.checkOut !== "-");
}

export function nextAttendanceId(_rows?: StoredAttendanceRow[]): string {
  return newAttendanceId();
}

export function sortSessions(rows: StoredAttendanceRow[]): StoredAttendanceRow[] {
  return [...rows].sort((a, b) => {
    const ta = parseTimeToMinutes(a.checkIn) ?? 0;
    const tb = parseTimeToMinutes(b.checkIn) ?? 0;
    if (ta !== tb) return ta - tb;
    return String(a.id).localeCompare(String(b.id), undefined, { numeric: true });
  });
}

export function sessionsOnDate(rows: StoredAttendanceRow[], employeeId: string, date: string): StoredAttendanceRow[] {
  return sortSessions(rows.filter((r) => r.employeeId === employeeId && r.date === date));
}

export function openSessionOf(rows: StoredAttendanceRow[]): StoredAttendanceRow | undefined {
  return sortSessions(rows).find((r) => hasCheckIn(r) && !hasCheckOut(r));
}

export function groupAttendanceByDate(rows: StoredAttendanceRow[]): Map<string, StoredAttendanceRow[]> {
  const map = new Map<string, StoredAttendanceRow[]>();
  for (const row of rows) {
    const list = map.get(row.date) ?? [];
    list.push(row);
    map.set(row.date, list);
  }
  return map;
}

export function aggregateDayMetrics(
  rows: StoredAttendanceRow[],
  shift?: ShiftTimes | null,
  otAfter = DEFAULT_OT_AFTER_HOUR,
): DayTimeMetrics {
  const sessions = sortSessions(rows.filter(hasCheckIn));
  if (!sessions.length) {
    return {
      netMin: 0,
      delayMin: 0,
      earlyMin: 0,
      otMin: 0,
      combinedShortMin: 0,
      hours: 0,
      portion: 0,
    };
  }
  const delayMin = delayMinutes(sessions[0].checkIn, shift?.startTime || DEFAULT_SHIFT_START);
  let netMin = 0;
  let lastOut = "";
  for (const session of sessions) {
    if (!hasCheckOut(session)) continue;
    netMin += netWorkMinutes(session.checkIn, session.checkOut, false);
    lastOut = session.checkOut;
  }
  netMin = applyDailyLunchBreak(netMin);
  const stillOpen = sessions.some((s) => !hasCheckOut(s));
  const earlyMin =
    !stillOpen && lastOut
      ? earlyLeaveMinutes(lastOut, shift?.endTime || DEFAULT_SHIFT_END, shift?.startTime || DEFAULT_SHIFT_START)
      : 0;
  const otMin = stillOpen ? 0 : Math.max(0, netMin - Math.max(1, otAfter) * 60);
  const hrs = shiftHours(shift);
  return {
    netMin,
    delayMin,
    earlyMin,
    otMin,
    combinedShortMin: delayMin + earlyMin,
    hours: netMin / 60,
    portion: shiftPortion(netMin, hrs),
  };
}

export type PunchSessionView = {
  id: string | number;
  checkIn: string;
  checkOut: string;
  location: string;
  checkOutLocation: string;
  breaks?: StoredAttendanceRow["breaks"];
};

export function toPunchSessionViews(rows: StoredAttendanceRow[]): PunchSessionView[] {
  return sortSessions(rows.filter(hasCheckIn)).map((r) => ({
    id: r.id,
    checkIn: r.checkIn,
    checkOut: hasCheckOut(r) ? r.checkOut : "",
    location: r.workLocationName || r.checkInLocation || "",
    checkOutLocation: r.checkOutLocation || "",
    breaks: r.breaks,
  }));
}
