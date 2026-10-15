import { flushCloudSyncNow, pinLocalSyncKey } from "@/lib/cloudSync";
import { markSystemDataActive } from "@/lib/systemDataBackup";
import { unmarkTombstoneIds } from "@/lib/cloudSyncMerge";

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
export function loadAttendance(_fallback: StoredAttendanceRow[] = []): StoredAttendanceRow[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const p = JSON.parse(raw) as StoredAttendanceRow[];
    if (!Array.isArray(p)) return [];
    return p.map((r) => ({
      ...r,
      employeeId: r.employeeId || "",
      breaks: Array.isArray(r.breaks) ? r.breaks : undefined,
    }));
  } catch {
    return [];
  }
}

export function saveAttendance(rows: StoredAttendanceRow[]) {
  const ts = Date.now();
  const stamped = rows.map((row) => ({
    ...row,
    id: row.id || newAttendanceId(),
    updatedAtMs: ts,
  }));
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
  localStorage.setItem(KEY, JSON.stringify(stamped));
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
}

export function persistAttendance(rows: StoredAttendanceRow[]) {
  saveAttendance(rows);
  pinLocalSyncKey(ATTENDANCE_KEY);
  void flushCloudSyncNow().catch(() => {});
}
