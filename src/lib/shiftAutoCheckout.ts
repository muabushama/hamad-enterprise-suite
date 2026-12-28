import { loadAttendance, persistAttendance, type AttendanceId, type StoredAttendanceRow } from "@/lib/attendanceStorage";
import { hasCheckIn, hasCheckOut, sessionStartedAt, currentShiftBucket } from "@/lib/attendanceSessions";
import { loadEmployees, type StoredEmployee } from "@/lib/employeesStorage";
import { DEFAULT_SHIFTS, loadShifts, type WorkShift } from "@/lib/shiftsStorage";
import { checkoutTimeLabel } from "@/lib/attendancePresence";
import { endOpenBreak } from "@/lib/attendanceBreaks";
import { readDemoSession } from "@/lib/demoAuth";
import { readSessionIdentity } from "@/lib/sessionIdentity";

export const SHIFT_END_CHECKOUT_NOTE = "انصراف تلقائي بنهاية الشيفت";

export function isShiftEndAutoCheckout(row: Pick<StoredAttendanceRow, "checkOutLocation" | "notes"> | undefined): boolean {
  if (!row) return false;
  const loc = String(row.checkOutLocation || "");
  const notes = String(row.notes || "");
  return loc.includes(SHIFT_END_CHECKOUT_NOTE) || notes.includes(SHIFT_END_CHECKOUT_NOTE);
}

export function shiftForEmployee(employeeId: string, employees: StoredEmployee[], shifts: WorkShift[]): WorkShift | undefined {
  const emp = employees.find((e) => e.id === employeeId);
  if (!emp?.shiftId) return undefined;
  return shifts.find((s) => s.id === emp.shiftId);
}

export function shiftEndForOpenRow(
  row: StoredAttendanceRow,
  shift: WorkShift | undefined,
  now = new Date(),
): Date | null {
  if (!hasCheckIn(row) || hasCheckOut(row)) return null;
  const fallback = row.date ? new Date(`${row.date}T12:00:00`) : now;
  const started = sessionStartedAt(row, fallback);
  if (!started) return null;
  const bucket = currentShiftBucket(started, shift);
  return bucket.end;
}

export function applyShiftEndAutoCheckouts(
  rows: StoredAttendanceRow[],
  employees: StoredEmployee[],
  shifts: WorkShift[],
  now = new Date(),
  onlyEmployeeId?: string,
): { rows: StoredAttendanceRow[]; closedIds: AttendanceId[] } {
  const closedIds: AttendanceId[] = [];
  const next = rows.map((row) => {
    if (onlyEmployeeId && row.employeeId !== onlyEmployeeId) return row;
    const shift = shiftForEmployee(row.employeeId, employees, shifts);
    if (!shift) return row;
    const endAt = shiftEndForOpenRow(row, shift, now);
    if (!endAt || now.getTime() < endAt.getTime()) return row;
    closedIds.push(row.id);
    const note = row.notes && !row.notes.includes(SHIFT_END_CHECKOUT_NOTE)
      ? `${row.notes} — ${SHIFT_END_CHECKOUT_NOTE}`
      : SHIFT_END_CHECKOUT_NOTE;
    return {
      ...row,
      checkOut: checkoutTimeLabel(endAt),
      checkOutAt: endAt.toISOString(),
      checkOutLocation: SHIFT_END_CHECKOUT_NOTE,
      status: "active",
      notes: note,
      breaks: endOpenBreak(row.breaks),
      updatedAtMs: now.getTime(),
    };
  });
  return { rows: next, closedIds };
}

export function actorEmployeeIdForAutoCheckout(): string | undefined {
  const session = readDemoSession();
  if (session?.mode === "admin" || session?.mode === "hr") return undefined;
  return session?.employeeId || readSessionIdentity() || undefined;
}

export function ensureShiftEndAutoCheckouts(now = new Date()): AttendanceId[] {
  if (typeof localStorage === "undefined") return [];
  const actor = actorEmployeeIdForAutoCheckout();
  if (!actor) return [];
  const { rows, closedIds } = applyShiftEndAutoCheckouts(
    loadAttendance(),
    loadEmployees([]),
    loadShifts(DEFAULT_SHIFTS),
    now,
    actor,
  );
  if (!closedIds.length) return [];
  persistAttendance(rows);
  return closedIds;
}
