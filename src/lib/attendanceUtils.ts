/** دقائق من بداية اليوم لقيمة HH:mm أو HH:mm:ss */
export function parseTimeToMinutes(t: string): number | null {
  if (!t || t === "-") return null;
  const m = String(t).trim().match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (Number.isNaN(h) || Number.isNaN(min) || h > 23 || min > 59) return null;
  return h * 60 + min;
}

export function parseClockParts(t: string): { hours: number; minutes: number; seconds: number } | null {
  if (!t || t === "-") return null;
  const m = String(t).trim().match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (!m) return null;
  const hours = Number(m[1]);
  const minutes = Number(m[2]);
  const seconds = m[3] != null ? Number(m[3]) : 0;
  if ([hours, minutes, seconds].some((n) => Number.isNaN(n)) || hours > 23 || minutes > 59 || seconds > 59) return null;
  return { hours, minutes, seconds };
}

export function localIsoDate(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function nowClockWithSeconds(d = new Date()): string {
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}:${String(d.getSeconds()).padStart(2, "0")}`;
}

export function clockOnDay(hm: string, day = new Date(), isoAt?: string): Date | null {
  if (isoAt) {
    const stamped = new Date(isoAt);
    if (!Number.isNaN(stamped.getTime())) return stamped;
  }
  const parts = parseClockParts(hm);
  if (!parts) return null;
  const d = new Date(day);
  d.setHours(parts.hours, parts.minutes, parts.seconds, 0);
  return d;
}

const GRACE_MIN = 5;
const BREAK_AFTER_MIN = 360;
const BREAK_MIN = 60;

export const DEFAULT_SHIFT_START = "08:00";
export const DEFAULT_SHIFT_END = "19:00";
export const DEFAULT_SHIFT_HOURS = 11;
export const DEFAULT_OT_AFTER_HOUR = 12;

export type ShiftTimes = {
  startTime?: string;
  endTime?: string;
  startTime2?: string;
  endTime2?: string;
};

function endMinutes(endTime: string, startMin: number): number {
  const end = parseTimeToMinutes(endTime);
  if (end == null) return startMin + DEFAULT_SHIFT_HOURS * 60;
  return end <= startMin ? end + 24 * 60 : end;
}

export function shiftDurationMinutes(shift?: ShiftTimes | null): number {
  const start = parseTimeToMinutes(shift?.startTime || DEFAULT_SHIFT_START) ?? 8 * 60;
  const end = endMinutes(shift?.endTime || DEFAULT_SHIFT_END, start);
  let total = Math.max(0, end - start);
  if (shift?.startTime2 && shift?.endTime2) {
    const s2 = parseTimeToMinutes(shift.startTime2) ?? 0;
    total += Math.max(0, endMinutes(shift.endTime2, s2) - s2);
  }
  return total || DEFAULT_SHIFT_HOURS * 60;
}

export function shiftHours(shift?: ShiftTimes | null): number {
  return shiftDurationMinutes(shift) / 60;
}

/** صافي دقائق العمل لفترة حضور/انصراف. الراحة المدفوعة لا تُخصم. */
export function netWorkMinutes(checkIn: string, checkOut: string, deductLunch = true): number {
  const a = parseTimeToMinutes(checkIn);
  const b = parseTimeToMinutes(checkOut);
  if (a == null || b == null) return 0;
  let out = b;
  if (out <= a) out += 24 * 60;
  let gross = out - a;
  if (deductLunch && gross > BREAK_AFTER_MIN) gross -= BREAK_MIN;
  return Math.max(0, gross);
}

export function applyDailyLunchBreak(netMin: number): number {
  return netMin > BREAK_AFTER_MIN ? Math.max(0, netMin - BREAK_MIN) : netMin;
}

export function delayMinutes(checkIn: string, shiftStart = DEFAULT_SHIFT_START): number {
  const a = parseTimeToMinutes(checkIn);
  const start = parseTimeToMinutes(shiftStart) ?? 8 * 60;
  if (a == null) return 0;
  return Math.max(0, a - (start + GRACE_MIN));
}

export function earlyLeaveMinutes(checkOut: string, shiftEnd = DEFAULT_SHIFT_END, shiftStart = DEFAULT_SHIFT_START): number {
  const b = parseTimeToMinutes(checkOut);
  if (b == null) return 0;
  const start = parseTimeToMinutes(shiftStart) ?? 8 * 60;
  const end = endMinutes(shiftEnd, start);
  let out = b;
  if (out < start - 6 * 60) out += 24 * 60;
  return Math.max(0, end - out);
}

/** الإضافي يبدأ بعد الساعة الـ 12 من الحضور */
export function overtimeMinutes(
  checkIn: string,
  checkOut: string,
  afterHour = DEFAULT_OT_AFTER_HOUR,
): number {
  const net = netWorkMinutes(checkIn, checkOut);
  return Math.max(0, net - Math.max(1, afterHour) * 60);
}

export function shiftPortion(netMin: number, shiftHrs = DEFAULT_SHIFT_HOURS): number {
  const denom = Math.max(0.5, shiftHrs) * 60;
  return Math.min(2, netMin / denom);
}

export function formatDurationMinutes(total: number): string {
  const sign = total < 0 ? "-" : "";
  const abs = Math.abs(Math.round(total));
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  return `${sign}${h}س ${m}د`;
}

export function formatHoursDecimal(hours: number, digits = 2): string {
  return `${hours.toLocaleString("ar-EG", { maximumFractionDigits: digits })} س`;
}

export type DayTimeMetrics = {
  netMin: number;
  delayMin: number;
  earlyMin: number;
  otMin: number;
  combinedShortMin: number;
  hours: number;
  portion: number;
};

export function dayTimeMetrics(
  checkIn: string,
  checkOut: string,
  shift?: ShiftTimes | null,
  otAfterHour = DEFAULT_OT_AFTER_HOUR,
): DayTimeMetrics {
  const netMin = netWorkMinutes(checkIn, checkOut);
  const delayMin = delayMinutes(checkIn, shift?.startTime || DEFAULT_SHIFT_START);
  const earlyMin = earlyLeaveMinutes(
    checkOut,
    shift?.endTime || DEFAULT_SHIFT_END,
    shift?.startTime || DEFAULT_SHIFT_START,
  );
  const otMin = overtimeMinutes(checkIn, checkOut, otAfterHour);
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
