import { isSeedDataDisabled, markSystemDataActive } from "@/lib/systemDataBackup";

const KEY = "erp_hr_shifts_v1";

export type WorkShift = {
  id: string;
  name: string;
  startTime: string;
  endTime: string;
  /** شيفت مقسوم إلى جزئين (فترتين) */
  split?: boolean;
  startTime2?: string;
  endTime2?: string;
};

export const DEFAULT_SHIFTS: WorkShift[] = [
  { id: "SH-1", name: "الشيفت الصباحي", startTime: "08:00", endTime: "19:00" },
  { id: "SH-2", name: "الشيفت المسائي", startTime: "16:00", endTime: "03:00" },
];

export function loadShifts(fallback: WorkShift[] = DEFAULT_SHIFTS): WorkShift[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return isSeedDataDisabled() ? [] : fallback;
    const p = JSON.parse(raw) as WorkShift[];
    return Array.isArray(p) ? p : isSeedDataDisabled() ? [] : fallback;
  } catch {
    return isSeedDataDisabled() ? [] : fallback;
  }
}

export function saveShifts(rows: WorkShift[]) {
  if (rows.length > 0) markSystemDataActive();
  localStorage.setItem(KEY, JSON.stringify(rows));
}

export function nextShiftId(rows: WorkShift[]): string {
  let max = 0;
  for (const r of rows) {
    const m = /^SH-(\d+)$/i.exec(r.id);
    if (m) max = Math.max(max, parseInt(m[1], 10));
  }
  return `SH-${max + 1}`;
}
