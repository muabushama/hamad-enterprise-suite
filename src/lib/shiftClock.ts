import { employeeWorkLocationIds, loadEmployees } from "@/lib/employeesStorage";
import { DEFAULT_SHIFTS, loadShifts, type WorkShift } from "@/lib/shiftsStorage";
import { loadWorkLocations, type WorkLocation } from "@/lib/workLocationsStorage";

export function normalizeClock(hours: number, minutes: number): string | null {
  if (!Number.isFinite(hours) || !Number.isFinite(minutes) || hours < 0 || hours > 23 || minutes < 0 || minutes > 59) {
    return null;
  }
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

export function parseFlexibleClock(raw?: string): string | null {
  const text = (raw || "").trim();
  if (!text) return null;
  const compact = text
    .replace(/\s+/g, " ")
    .replace(/[٫.]/g, ":")
    .replace(/صباحاً|صباحا|صباح/gi, "ص")
    .replace(/مساءً|مساء|بعد الظهر/gi, "م");
  const am = /(?:\bAM\b|ص)/i.test(compact);
  const pm = /(?:\bPM\b|م)/i.test(compact);
  const match = /(\d{1,2})\s*[:]\s*(\d{1,2})/.exec(compact) || /(\d{1,2})/.exec(compact);
  if (!match) return null;
  let hours = Number(match[1]);
  const minutes = match[2] != null ? Number(match[2]) : 0;
  if (pm && hours < 12) hours += 12;
  if (am && hours === 12) hours = 0;
  if (!am && !pm && hours === 24) hours = 0;
  return normalizeClock(hours, minutes);
}

export function formatClock12ar(value?: string): string {
  const parsed = parseFlexibleClock(value);
  if (!parsed) return "";
  const [hRaw, mRaw] = parsed.split(":");
  const h = Number(hRaw);
  const m = Number(mRaw);
  const suffix = h < 12 ? "صباحاً" : "مساءً";
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${suffix}`;
}

export function clockToMinutes(value?: string): number | null {
  const parsed = parseFlexibleClock(value);
  if (!parsed) return null;
  const [h, m] = parsed.split(":").map(Number);
  return h * 60 + m;
}

export function minutesToClock(total: number): string {
  const wrapped = ((total % (24 * 60)) + 24 * 60) % (24 * 60);
  return normalizeClock(Math.floor(wrapped / 60), wrapped % 60) || "00:00";
}

export function addClockMinutes(value: string, minutes: number): string {
  const start = clockToMinutes(value);
  if (start == null) return value;
  return minutesToClock(start + minutes);
}

export function shiftUsualTimes(shift: WorkShift | undefined, stepMinutes = 30): string[] {
  if (!shift?.startTime) return ["08:00", "09:00", "10:00", "11:00", "12:00", "13:00", "14:00", "15:00", "16:00", "17:00"];
  const starts = [shift.startTime, shift.split ? shift.startTime2 : undefined].filter(Boolean) as string[];
  const ends = [shift.endTime, shift.split ? shift.endTime2 : undefined].filter(Boolean) as string[];
  const out = new Set<string>();
  starts.forEach((start, i) => {
    const end = ends[i] || shift.endTime;
    let cur = clockToMinutes(start);
    const stop = clockToMinutes(end);
    if (cur == null || stop == null) return;
    const last = stop <= cur ? stop + 24 * 60 : stop;
    while (cur <= last) {
      out.add(minutesToClock(cur));
      cur += stepMinutes;
    }
  });
  return [...out].sort((a, b) => (clockToMinutes(a) ?? 0) - (clockToMinutes(b) ?? 0));
}

export function employeeAssignedShift(employeeId?: string): WorkShift | undefined {
  if (!employeeId) return undefined;
  const emp = loadEmployees([]).find((e) => e.id === employeeId);
  if (!emp?.shiftId) return undefined;
  return loadShifts(DEFAULT_SHIFTS).find((s) => s.id === emp.shiftId);
}

export function employeeAssignedLocations(employeeId?: string): WorkLocation[] {
  if (!employeeId) return [];
  const emp = loadEmployees([]).find((e) => e.id === employeeId);
  const ids = employeeWorkLocationIds(emp);
  const all = loadWorkLocations();
  return all.filter((l) => ids.includes(l.id));
}

export function defaultPermissionWindow(shift?: WorkShift): { fromTime: string; toTime: string } {
  const fromTime = shift?.startTime || "10:00";
  return { fromTime, toTime: addClockMinutes(fromTime, 60) };
}
