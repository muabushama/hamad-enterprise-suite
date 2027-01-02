import { normalizeEgyptLatLng } from "@/lib/attendanceGeo";
import { isSeedDataDisabled, markSystemDataActive } from "@/lib/systemDataBackup";
import { readBusinessRaw, writeBusinessRaw } from "@/lib/erpStore";

const KEY = "erp_hr_work_locations_v1";

export type WorkLocationKind = "warehouse" | "shop" | "office" | "other";

export type WorkLocation = {
  id: string;
  name: string;
  kind: WorkLocationKind;
  /** فرع النشاط الذي يتبعه المكتب/المخزن */
  activityBranchId?: string;
  /** القسم المسؤول عن مكان العمل */
  departmentId?: string;
  /** مخزن من شاشة المخازن (WH-xxx) — لفروع المخازن */
  warehouseId?: string;
  /** مرجع اختياري لمخزن من هيكل المخازن (مثل WH-001 أو كود المخزن) */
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

export function workLocationKindLabel(kind: WorkLocationKind): string {
  if (kind === "warehouse") return "مخزن";
  if (kind === "shop") return "محل";
  if (kind === "office") return "مكتب";
  return "أخرى";
}

function normalizeLocation(row: Partial<WorkLocation> & { id?: string; name?: string }): WorkLocation {
  return {
    id: row.id || `LOC-${Date.now().toString(36)}`,
    name: (row.name || "").trim() || "مكان عمل",
    kind: row.kind === "warehouse" || row.kind === "shop" || row.kind === "office" ? row.kind : "other",
    activityBranchId: row.activityBranchId?.trim() || undefined,
    departmentId: row.departmentId?.trim() || undefined,
    warehouseId: row.warehouseId?.trim() || undefined,
    warehouseRef: row.warehouseRef?.trim() || undefined,
    address: row.address?.trim() || undefined,
    lat: (() => {
      const lat = Number(row.lat);
      const lng = Number(row.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return row.lat;
      return String(normalizeEgyptLatLng(lat, lng).lat);
    })(),
    lng: (() => {
      const lat = Number(row.lat);
      const lng = Number(row.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return row.lng;
      return String(normalizeEgyptLatLng(lat, lng).lng);
    })(),
    radiusMeters: row.radiusMeters,
    singlePunch: row.singlePunch,
    notes: row.notes?.trim() || undefined,
  };
}

export function loadWorkLocations(fallback: WorkLocation[] = DEFAULT_WORK_LOCATIONS): WorkLocation[] {
  try {
    const raw = readBusinessRaw(KEY);
    if (!raw) return (isSeedDataDisabled() ? [] : fallback).map(normalizeLocation);
    const p = JSON.parse(raw) as WorkLocation[];
    return Array.isArray(p) ? p.map(normalizeLocation) : (isSeedDataDisabled() ? [] : fallback).map(normalizeLocation);
  } catch {
    return (isSeedDataDisabled() ? [] : fallback).map(normalizeLocation);
  }
}

export function saveWorkLocations(rows: WorkLocation[]) {
  if (rows.length > 0) markSystemDataActive();
  void writeBusinessRaw(KEY, JSON.stringify(rows));
}
