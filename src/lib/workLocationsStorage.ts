import { isSeedDataDisabled, markSystemDataActive } from "@/lib/systemDataBackup";

const KEY = "erp_hr_work_locations_v1";

export type WorkLocationKind = "warehouse" | "shop" | "office" | "other";

export type WorkLocation = {
  id: string;
  name: string;
  kind: WorkLocationKind;
  /** مرجع اختياري لمخزن من هيكل المخازن (مثل WH-001) */
  warehouseRef?: string;
  /** العنوان النصي */
  address?: string;
  /** إحداثيات اللوكيشن للبصمة الجغرافية */
  lat?: string;
  lng?: string;
  /** نطاق البصم بالمتر (50–200) */
  radiusMeters?: number;
  /** السماح بالبصم مرة واحدة فقط */
  singlePunch?: boolean;
  notes?: string;
};

export const DEFAULT_WORK_LOCATIONS: WorkLocation[] = [
  { id: "LOC-1", name: "المحل — الكاشير", kind: "shop" },
  { id: "LOC-2", name: "مخزن المحل الرئيسي — الاستلام", kind: "warehouse", warehouseRef: "MK126" },
  { id: "LOC-3", name: "مكتب الإدارة", kind: "office" },
];

export function loadWorkLocations(fallback: WorkLocation[] = DEFAULT_WORK_LOCATIONS): WorkLocation[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return isSeedDataDisabled() ? [] : fallback;
    const p = JSON.parse(raw) as WorkLocation[];
    return Array.isArray(p) ? p : isSeedDataDisabled() ? [] : fallback;
  } catch {
    return isSeedDataDisabled() ? [] : fallback;
  }
}

export function saveWorkLocations(rows: WorkLocation[]) {
  if (rows.length > 0) markSystemDataActive();
  localStorage.setItem(KEY, JSON.stringify(rows));
}
