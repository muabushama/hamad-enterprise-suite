import { forceLocalStorageSet, pinLocalSyncKey } from "@/lib/cloudSync";
import { markSystemDataActive } from "@/lib/systemDataBackup";
import { parseSyncObjectArray, syncValueRecordIds, unmarkTombstoneIds } from "@/lib/cloudSyncMerge";
import {
  compactAttendanceValue,
  recallAttendanceFull,
  rememberAttendanceFull,
} from "@/lib/localStorageQuota";
import { ownerEmployeeId } from "@/lib/attendanceMatch";
import type { StoredEmployee } from "@/lib/employeesStorage";
import { readBusinessRaw, writeBusinessRaw, writeBusinessRawAuthoritative } from "@/lib/erpStore";

const KEY = "erp_attendance_v2";
export const ATTENDANCE_KEY = KEY;
export const ERP_ATTENDANCE_CHANGED_EVENT = "erp-attendance-changed";

/** راحة مدفوعة أثناء الشيفت — لا تُخصم من المرتب */
export type AttendanceBreak = {
  startedAt: string;
  endedAt?: string;
};

export type AttendanceId = string | number;

export type StoredAttendanceRow = {
  id: AttendanceId;
  employeeId: string;
  name: string;
  department: string;
  checkIn: string;
  checkOut: string;
  /** وقت البصمة الفعلي — التايمر يعتمد عليه عشان ما يبدأش من ثواني الدقيقة */
  checkInAt?: string;
  checkOutAt?: string;
  checkInLocation?: string;
  checkOutLocation?: string;
  /** فترات الراحة المدفوعة (بدون خصم) */
  breaks?: AttendanceBreak[];
  status: string;
  date: string;
  /** مكان تسجيل الحضور من القائمة المسجّلة */
  workLocationId?: string;
  workLocationName?: string;
  shiftId?: string;
  shiftName?: string;
  /** يوم بمرتب مضاعف (أعياد) */
  holidayDouble?: boolean;
  /** ملاحظة على سجل الحضور */
  notes?: string;
  updatedAtMs?: number;
};

export const DEFAULT_ATTENDANCE: StoredAttendanceRow[] = [
  { id: 1, employeeId: "EMP-001", name: "أحمد محمد علي", department: "المبيعات", checkIn: "08:05", checkOut: "17:30", status: "active", date: "2026-03-24" },
  { id: 2, employeeId: "EMP-001", name: "أحمد محمد علي", department: "المبيعات", checkIn: "08:00", checkOut: "17:00", status: "active", date: "2026-03-25" },
  { id: 3, employeeId: "EMP-001", name: "أحمد محمد علي", department: "المبيعات", checkIn: "08:20", checkOut: "16:00", status: "active", date: "2026-03-26" },
  { id: 4, employeeId: "EMP-002", name: "محمود حسن إبراهيم", department: "المخازن", checkIn: "08:30", checkOut: "17:15", status: "active", date: "2026-03-24" },
  { id: 5, employeeId: "EMP-002", name: "محمود حسن إبراهيم", department: "المخازن", checkIn: "08:10", checkOut: "18:00", status: "active", date: "2026-03-25" },
  { id: 6, employeeId: "EMP-003", name: "خالد أحمد محمد", department: "المشتريات", checkIn: "09:15", checkOut: "-", status: "pending", date: "2026-03-28" },
  { id: 7, employeeId: "EMP-004", name: "سارة محمد علي", department: "المحاسبة", checkIn: "-", checkOut: "-", status: "inactive", date: "2026-03-28" },
  { id: 8, employeeId: "EMP-005", name: "عمر حسين", department: "المخازن", checkIn: "08:02", checkOut: "17:45", status: "active", date: "2026-03-27" },
  { id: 9, employeeId: "EMP-005", name: "عمر حسين", department: "المخازن", checkIn: "07:55", checkOut: "17:10", status: "active", date: "2026-03-28" },
];

export function newAttendanceId(): string {
  return `ATT-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function attendanceIdEq(left: unknown, right: unknown) {
  return String(left ?? "") === String(right ?? "");
}

/** التخزين الفاضي = قائمة فاضية. DEFAULT_ATTENDANCE للاختبارات فقط */
export function stampAttendanceRows(rows: StoredAttendanceRow[]): StoredAttendanceRow[] {
  return rows.map((row) => ({
    ...row,
    id: row.id || newAttendanceId(),
    updatedAtMs: row.updatedAtMs || Date.now(),
  }));
}

function mapAttendanceRows(raw: string): StoredAttendanceRow[] {
  return parseSyncObjectArray(raw).map((r) => ({
    ...(r as StoredAttendanceRow),
    id: (r as StoredAttendanceRow).id,
    employeeId: String(r.employeeId || ""),
    name: String((r as StoredAttendanceRow).name || ""),
    department: String((r as StoredAttendanceRow).department || ""),
    checkIn: String((r as StoredAttendanceRow).checkIn || ""),
    checkOut: String((r as StoredAttendanceRow).checkOut || ""),
    status: String((r as StoredAttendanceRow).status || ""),
    date: String((r as StoredAttendanceRow).date || ""),
    checkInAt: typeof r.checkInAt === "string" ? r.checkInAt : undefined,
    checkOutAt: typeof r.checkOutAt === "string" ? r.checkOutAt : undefined,
    breaks: Array.isArray(r.breaks) ? (r.breaks as StoredAttendanceRow["breaks"]) : undefined,
  }));
}

export function loadAttendance(_fallback: StoredAttendanceRow[] = []): StoredAttendanceRow[] {
  try {
    const local = readBusinessRaw(KEY);
    const memory = recallAttendanceFull();
    if (memory) rememberAttendanceFull(memory);
    if (local) rememberAttendanceFull(local);
    const raw = recallAttendanceFull() || local;
    if (!raw) return [];
    return mapAttendanceRows(raw);
  } catch {
    return [];
  }
}

export function saveAttendance(rows: StoredAttendanceRow[]) {
  const stamped = stampAttendanceRows(rows);
  if (stamped.length > 0) markSystemDataActive();
  unmarkTombstoneIds(KEY, [
    ...stamped.map((row) => String(row.id)),
    "1",
    "2",
    "3",
    "4",
    "5",
    "6",
    "7",
  ]);
  const payload = JSON.stringify(stamped);
  rememberAttendanceFull(payload);
  const windowPayload = compactAttendanceValue(payload);
  const windowIds = syncValueRecordIds(windowPayload);
  try {
    void writeBusinessRaw(KEY, payload);
  } catch {
    /* quota — force compact window below */
  }
  if (windowIds.some((id) => !syncValueRecordIds(readBusinessRaw(KEY)).includes(id))) {
    forceLocalStorageSet(KEY, windowPayload);
  }
  if (windowIds.some((id) => !syncValueRecordIds(readBusinessRaw(KEY)).includes(id))) {
    throw new Error("ما قدرناش نحفظ البصمة على الجهاز — مساحة التخزين ممتلئة. الأرشيف الأقدم موجود على السحابة.");
  }
  try {
    window.setTimeout(() => {
      try {
        window.dispatchEvent(new Event(ERP_ATTENDANCE_CHANGED_EVENT));
      } catch {
        /* ignore */
      }
    }, 0);
  } catch {
    /* ignore */
  }
  return stamped;
}

export function persistAttendance(rows: StoredAttendanceRow[]) {
  pinLocalSyncKey(ATTENDANCE_KEY, 20_000);
  const stamped = saveAttendance(rows);
  void writeBusinessRawAuthoritative(KEY, JSON.stringify(stamped)).catch(() => {});
}

export async function persistAttendanceAndPush(rows: StoredAttendanceRow[], requiredIds: AttendanceId[] = []) {
  pinLocalSyncKey(ATTENDANCE_KEY, 20_000);
  const marked = requiredIds.length
    ? rows.map((row) =>
        requiredIds.some((id) => attendanceIdEq(row.id, id)) ? { ...row, punch: true } : row,
      )
    : rows;
  const stamped = saveAttendance(marked);
  const payload = JSON.stringify(stamped);
  await writeBusinessRawAuthoritative(KEY, payload);
}

/** اربط بصمات التطبيق اللي اتحفظت بإيميل/اسم بالموظف الصحيح */
export function relinkAttendanceToEmployees(employees: StoredEmployee[]): boolean {
  const rows = loadAttendance();
  let changed = false;
  const next = rows.map((row) => {
    const owner = ownerEmployeeId(row, employees);
    if (!owner || owner === row.employeeId) return row;
    changed = true;
    return {
      ...row,
      employeeId: owner,
      name: employees.find((e) => e.id === owner)?.name || row.name,
    };
  });
  if (changed) saveAttendance(next);
  return changed;
}
