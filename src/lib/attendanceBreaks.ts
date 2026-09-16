import type { AttendanceBreak } from "@/lib/attendanceStorage";

export function isOnBreak(breaks?: AttendanceBreak[] | null): boolean {
  return Boolean(breaks?.some((b) => !b.endedAt));
}

export function startBreak(breaks: AttendanceBreak[] = []): AttendanceBreak[] {
  if (isOnBreak(breaks)) return breaks;
  return [...breaks, { startedAt: new Date().toISOString() }];
}

export function endOpenBreak(breaks: AttendanceBreak[] = [], at = new Date()): AttendanceBreak[] {
  const endedAt = at.toISOString();
  return breaks.map((b) => (b.endedAt ? b : { ...b, endedAt }));
}

export function breakDurationMs(breaks: AttendanceBreak[] = [], now = new Date()): number {
  return breaks.reduce((sum, b) => {
    const start = Date.parse(b.startedAt);
    if (Number.isNaN(start)) return sum;
    const end = b.endedAt ? Date.parse(b.endedAt) : now.getTime();
    if (Number.isNaN(end)) return sum;
    return sum + Math.max(0, end - start);
  }, 0);
}

export function formatElapsedMs(ms: number): string {
  const total = Math.floor(Math.max(0, ms) / 1000);
  const hh = String(Math.floor(total / 3600)).padStart(2, "0");
  const mm = String(Math.floor((total % 3600) / 60)).padStart(2, "0");
  const ss = String(total % 60).padStart(2, "0");
  return `${hh}:${mm}:${ss}`;
}
