import { isSeedDataDisabled, markSystemDataActive } from "@/lib/systemDataBackup";
import { readBusinessRaw, writeBusinessRaw } from "@/lib/erpStore";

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
    const raw = readBusinessRaw(KEY);
    if (!raw) return isSeedDataDisabled() ? [] : fallback;
    const p = JSON.parse(raw) as WorkShift[];
    return Array.isArray(p) ? p : isSeedDataDisabled() ? [] : fallback;
  } catch {
    return isSeedDataDisabled() ? [] : fallback;
  }
}

export function saveShifts(rows: WorkShift[]): boolean {
  if (rows.length > 0) markSystemDataActive();
  try {
    void writeBusinessRaw(KEY, JSON.stringify(rows));
    return true;
  } catch {
    return false;
  }
}

export function upsertShift(row: WorkShift): boolean {
  const rows = loadShifts(DEFAULT_SHIFTS);
  const idx = rows.findIndex((s) => s.id === row.id);
  if (idx >= 0) rows[idx] = { ...rows[idx], ...row };
  else rows.push(row);
  return saveShifts(rows);
}

export function nextShiftId(rows: WorkShift[]): string {
  const used = new Set(rows.map((r) => r.id));
  let id = `SH-${Date.now().toString(36)}`;
  while (used.has(id)) {
    id = `SH-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
  }
  return id;
}
