/** دقائق من بداية اليوم لقيمة HH:mm */
export function parseTimeToMinutes(t: string): number | null {
  if (!t || t === "-") return null;
  const m = t.match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (Number.isNaN(h) || Number.isNaN(min)) return null;
  return h * 60 + min;
}

const GRACE_MIN = 5;
const STD_START = 8 * 60;
const BREAK_AFTER_MIN = 360;
const BREAK_MIN = 60;
const EXPECTED_NET = 8 * 60;

/** صافي دقائق العمل ليوم واحد */
export function netWorkMinutes(checkIn: string, checkOut: string): number {
  const a = parseTimeToMinutes(checkIn);
  const b = parseTimeToMinutes(checkOut);
  if (a == null || b == null || b <= a) return 0;
  let gross = b - a;
  if (gross > BREAK_AFTER_MIN) gross -= BREAK_MIN;
  return Math.max(0, gross);
}

export function delayMinutes(checkIn: string): number {
  const a = parseTimeToMinutes(checkIn);
  if (a == null) return 0;
  const limit = STD_START + GRACE_MIN;
  return Math.max(0, a - limit);
}

export function overtimeMinutes(checkIn: string, checkOut: string): number {
  const net = netWorkMinutes(checkIn, checkOut);
  return Math.max(0, net - EXPECTED_NET);
}

export function formatDurationMinutes(total: number): string {
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${h}س ${m}د`;
}
