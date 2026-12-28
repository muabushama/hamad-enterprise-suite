import { newAttendanceId, type StoredAttendanceRow } from "@/lib/attendanceStorage";
import { attendanceBelongsToEmployee, isPunchOnDay } from "@/lib/attendanceMatch";
import type { StoredEmployee } from "@/lib/employeesStorage";
import {
  applyDailyLunchBreak,
  clockOnDay,
  DEFAULT_OT_AFTER_HOUR,
  DEFAULT_SHIFT_END,
  DEFAULT_SHIFT_START,
  localIsoDate,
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

export function sessionsOnDate(
  rows: StoredAttendanceRow[],
  employeeId: string,
  date: string,
  employees: StoredEmployee[] = [],
): StoredAttendanceRow[] {
  const emp = employees.find((e) => e.id === employeeId);
  return sortSessions(
    rows.filter(
      (r) =>
        (r.employeeId === employeeId || attendanceBelongsToEmployee(r, emp, employeeId)) &&
        (r.date === date || isPunchOnDay(r, date)),
    ),
  );
}

export function openSessionOf(rows: StoredAttendanceRow[]): StoredAttendanceRow | undefined {
  return sortSessions(rows).find((r) => hasCheckIn(r) && !hasCheckOut(r));
}

/** حركات أمس واليوم عشان تايمر الشيفت اللي بيمتد بعد منتصف الليل */
export function sessionsAroundShift(
  rows: StoredAttendanceRow[],
  employeeId: string,
  date: string,
  employees: StoredEmployee[] = [],
): StoredAttendanceRow[] {
  const day = new Date(`${date}T12:00:00`);
  const prev = localIsoDate(new Date(day.getTime() - 24 * 60 * 60 * 1000));
  const next = localIsoDate(new Date(day.getTime() + 24 * 60 * 60 * 1000));
  const seen = new Set<string>();
  const out: StoredAttendanceRow[] = [];
  for (const session of [
    ...sessionsOnDate(rows, employeeId, prev, employees),
    ...sessionsOnDate(rows, employeeId, date, employees),
    ...sessionsOnDate(rows, employeeId, next, employees),
  ]) {
    const id = String(session.id);
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(session);
  }
  return sortSessions(out);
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

function sessionRangeMinutes(row: StoredAttendanceRow): { start: number; end: number } | null {
  const start = parseTimeToMinutes(row.checkIn);
  if (start == null || !hasCheckOut(row)) return null;
  const end = parseTimeToMinutes(row.checkOut);
  if (end == null) return null;
  return { start, end: end <= start ? end + 24 * 60 : end };
}

function unionWorkMinutes(ranges: { start: number; end: number }[]): number {
  if (!ranges.length) return 0;
  const sorted = [...ranges].sort((a, b) => a.start - b.start || a.end - b.end);
  let total = 0;
  let cur = { ...sorted[0] };
  for (const next of sorted.slice(1)) {
    if (next.start <= cur.end) {
      cur.end = Math.max(cur.end, next.end);
      continue;
    }
    total += cur.end - cur.start;
    cur = { ...next };
  }
  return total + Math.max(0, cur.end - cur.start);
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
  const shiftStart = shift?.startTime || DEFAULT_SHIFT_START;
  const shiftEnd = shift?.endTime || DEFAULT_SHIFT_END;
  const startMin = parseTimeToMinutes(shiftStart) ?? 8 * 60;
  let endMin = parseTimeToMinutes(shiftEnd) ?? 19 * 60;
  if (endMin <= startMin) endMin += 24 * 60;
  let firstIn = parseTimeToMinutes(sessions[0].checkIn);
  if (firstIn != null && firstIn < startMin - 6 * 60) firstIn += 24 * 60;
  const arrivedDuringShift = firstIn != null && firstIn < endMin;
  const delayMin = arrivedDuringShift ? delayMinutes(sessions[0].checkIn, shiftStart) : 0;
  const ranges = sessions.map(sessionRangeMinutes).filter((r): r is { start: number; end: number } => Boolean(r));
  const netMin = applyDailyLunchBreak(unionWorkMinutes(ranges));
  const stillOpen = sessions.some((s) => !hasCheckOut(s));
  const lastClosed = [...sessions].reverse().find(hasCheckOut);
  const earlyMin =
    !stillOpen && lastClosed && arrivedDuringShift
      ? earlyLeaveMinutes(lastClosed.checkOut, shiftEnd, shiftStart)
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
  checkInAt?: string;
  checkOutAt?: string;
  location: string;
  checkOutLocation: string;
  breaks?: StoredAttendanceRow["breaks"];
};

export function toPunchSessionViews(rows: StoredAttendanceRow[]): PunchSessionView[] {
  return sortSessions(rows.filter(hasCheckIn)).map((r) => ({
    id: r.id,
    checkIn: r.checkIn,
    checkOut: hasCheckOut(r) ? r.checkOut : "",
    checkInAt: r.checkInAt,
    checkOutAt: r.checkOutAt,
    location: r.workLocationName || r.checkInLocation || "",
    checkOutLocation: r.checkOutLocation || "",
    breaks: r.breaks,
  }));
}

export type ShiftBucketRange = { start: Date; end: Date };

function dayAtMinutes(day: Date, minutes: number): Date {
  const d = new Date(day);
  d.setHours(0, 0, 0, 0);
  d.setMinutes(minutes);
  return d;
}

/** نافذة الشيفت (أو ما بعد انتهائه) اللي تقع فيها اللحظة دي */
export function currentShiftBucket(at: Date, shift?: ShiftTimes | null): ShiftBucketRange {
  const startMin = parseTimeToMinutes(shift?.startTime || DEFAULT_SHIFT_START) ?? 8 * 60;
  const lastEnd = shift?.endTime2 || shift?.endTime || DEFAULT_SHIFT_END;
  const endMin = parseTimeToMinutes(lastEnd) ?? 19 * 60;
  const overnight = endMin <= startMin;
  const nowMin = at.getHours() * 60 + at.getMinutes() + at.getSeconds() / 60;
  const atMin = (offset: number, min: number) => {
    const d = new Date(at);
    d.setDate(d.getDate() + offset);
    return dayAtMinutes(d, min);
  };

  if (overnight) {
    if (nowMin >= startMin) return { start: atMin(0, startMin), end: atMin(1, endMin) };
    if (nowMin < endMin) return { start: atMin(-1, startMin), end: atMin(0, endMin) };
    return { start: atMin(0, endMin), end: atMin(0, startMin) };
  }
  if (nowMin >= startMin && nowMin < endMin) return { start: atMin(0, startMin), end: atMin(0, endMin) };
  if (nowMin >= endMin) return { start: atMin(0, endMin), end: atMin(1, startMin) };
  return { start: atMin(-1, endMin), end: atMin(0, startMin) };
}

export function sessionStartedAt(
  row: Pick<PunchSessionView, "checkIn" | "checkInAt"> | Pick<StoredAttendanceRow, "checkIn" | "checkInAt">,
  fallback = new Date(),
): Date | null {
  return clockOnDay(String(row.checkIn || ""), fallback, row.checkInAt);
}

export function sessionEndedAt(
  row: Pick<PunchSessionView, "checkOut" | "checkOutAt"> | Pick<StoredAttendanceRow, "checkOut" | "checkOutAt">,
  fallback = new Date(),
): Date | null {
  if (!hasCheckOut(row as StoredAttendanceRow)) return null;
  return clockOnDay(String(row.checkOut || ""), fallback, row.checkOutAt);
}

/** مجموع وقت الشيفت الحالي: يكمل بعد خروج/دخول، ويصفر بعد انتهاء الشيفت وحضور جديد */
export function accumulatedShiftMs(
  sessions: Array<
    Pick<PunchSessionView, "checkIn" | "checkOut" | "checkInAt" | "checkOutAt">
  >,
  now = new Date(),
  shift?: ShiftTimes | null,
): number {
  const dated = sessions
    .map((s) => ({ s, start: sessionStartedAt(s, now) }))
    .filter((x): x is { s: (typeof sessions)[number]; start: Date } => Boolean(x.start));
  if (!dated.length) return 0;
  const open = dated.find((x) => !hasCheckOut(x.s as StoredAttendanceRow));
  const latest = dated.reduce((a, b) => (a.start > b.start ? a : b));
  const bucket = currentShiftBucket(open?.start ?? latest.start, shift);
  let ms = 0;
  for (const { s, start } of dated) {
    if (start < bucket.start || start >= bucket.end) continue;
    const end = sessionEndedAt(s, now) ?? (hasCheckOut(s as StoredAttendanceRow) ? start : now);
    let delta = end.getTime() - start.getTime();
    if (delta < 0) delta += 24 * 60 * 60 * 1000;
    ms += Math.max(0, delta);
  }
  return ms;
}

export function formatShiftElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const hh = String(Math.floor(total / 3600)).padStart(2, "0");
  const mm = String(Math.floor((total % 3600) / 60)).padStart(2, "0");
  const ss = String(total % 60).padStart(2, "0");
  return `${hh}:${mm}:${ss}`;
}
