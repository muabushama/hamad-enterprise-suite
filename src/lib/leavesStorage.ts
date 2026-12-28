import { flushCloudSyncNow, pinLocalSyncKey } from "@/lib/cloudSync";
import { markSystemDataActive } from "@/lib/systemDataBackup";
import { unmarkTombstoneIds } from "@/lib/cloudSyncMerge";
import { isPermissionLeaveName, isTimeOffLeaveName } from "@/lib/leaveTypesStorage";

const KEY = "erp_leaves_v1";
export const LEAVES_KEY = KEY;
export const ERP_LEAVES_CHANGED_EVENT = "erp-leaves-changed";

export type LeaveId = string | number;

export type LeaveRecord = {
  id: LeaveId;
  employeeId: string;
  employeeName: string;
  type: string;
  from: string;
  to: string;
  days: number;
  status: "pending" | "approved" | "rejected" | "postponed";
  /** سبب / تبرير طلب الإجازة */
  reason?: string;
  /** طريقة احتساب الراتب في الإجازة */
  payType?: "paid" | "unpaid" | "deducted";
  /** مرجع إجازة موسمية من سياسة HR إن وجدت */
  seasonalHolidayId?: string;
  /** ساعات المغادرة المؤقتة / التأخير / الانصراف المبكر */
  hours?: number;
  /** دقائق التايمر المختار لطلب الراحة */
  timerMinutes?: number;
  /** تايمر مفتوح — بدون مدة محددة مسبقاً */
  openTimer?: boolean;
  /** ساعة بداية الإذن (HH:MM) */
  fromTime?: string;
  /** ساعة نهاية الإذن (HH:MM) */
  toTime?: string;
  /** إجازة يوم كامل أو جزء من اليوم */
  category?: "leave" | "time_off";
  /** شيفت الموظف وقت تقديم الطلب */
  shiftId?: string;
  /** أماكن العمل المعتمدة وقت التقديم */
  workLocationIds?: string[];
  /** الطلب الأصلي كما قدّمه الموظف */
  requestedDays?: number;
  requestedFrom?: string;
  requestedTo?: string;
  requestedType?: string;
  requestedHours?: number;
  /** ساعات الإذن المستخدمة فعلياً بعد العودة */
  usedHours?: number;
  /** ساعات مُعادة للرصيد الأسبوعي */
  returnedHours?: number;
  adminEdits?: LeaveAdminEdit[];
  adminNote?: string;
  updatedAtMs?: number;
};

export type LeaveAdminEdit = {
  at: string;
  by: string;
  field: string;
  from: string;
  to: string;
  note?: string;
};

export function minutesFromClock(time?: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec((time || "").trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes) || hours > 23 || minutes > 59) return null;
  return hours * 60 + minutes;
}

export function hoursBetweenTimes(fromTime: string, toTime: string): number {
  const start = minutesFromClock(fromTime);
  const end = minutesFromClock(toTime);
  if (start == null || end == null || end <= start) return 0;
  return (end - start) / 60;
}

export function leaveTimerLabel(
  row: Pick<LeaveRecord, "type" | "category" | "hours" | "timerMinutes" | "openTimer" | "fromTime" | "toTime">,
): string | null {
  if (isPermissionLeaveName(row.type) && (row.fromTime || row.toTime)) {
    return `من ${row.fromTime || "—"} إلى ${row.toTime || "—"}`;
  }
  if (row.category !== "time_off" && !isTimeOffLeaveName(row.type)) return null;
  if (row.openTimer) return "تايمر مفتوح";
  const mins = row.timerMinutes || (row.hours ? Math.round(row.hours * 60) : 0);
  if (!mins) return isPermissionLeaveName(row.type) ? "إذن" : "راحة";
  if (mins < 60) return `${mins} دقيقة`;
  const hours = mins / 60;
  return Number.isInteger(hours) ? `${hours} ساعة` : `${hours.toLocaleString("ar-EG", { maximumFractionDigits: 2 })} ساعة`;
}

export function isArchivedLeaveStatus(status: LeaveRecord["status"]): boolean {
  return status === "approved" || status === "rejected" || status === "postponed";
}

export function withLeaveSnapshot(row: LeaveRecord): LeaveRecord {
  return {
    ...row,
    requestedDays: row.requestedDays ?? row.days,
    requestedFrom: row.requestedFrom ?? row.from,
    requestedTo: row.requestedTo ?? row.to,
    requestedType: row.requestedType ?? row.type,
    requestedHours: row.requestedHours ?? row.hours,
  };
}

export function applyAdminLeaveEdit(
  prev: LeaveRecord,
  next: Partial<LeaveRecord>,
  by: string,
): LeaveRecord {
  const base = withLeaveSnapshot(prev);
  const edits = [...(base.adminEdits || [])];
  const track = (field: string, fromVal: string, toVal: string, note: string) => {
    if (fromVal === toVal) return;
    edits.push({
      at: new Date().toISOString(),
      by: by || "admin",
      field,
      from: fromVal,
      to: toVal,
      note,
    });
  };
  if (next.days != null) {
    track("days", String(base.days), String(next.days), `عدّل الأدمن المدة من ${base.days} أيام إلى ${next.days} يوم`);
  }
  if (next.from) track("from", base.from, next.from, `عدّل الأدمن تاريخ البداية من ${base.from} إلى ${next.from}`);
  if (next.to) track("to", base.to, next.to, `عدّل الأدمن تاريخ النهاية من ${base.to} إلى ${next.to}`);
  if (next.type) track("type", base.type, next.type, `حوّل الأدمن نوع الطلب من «${base.type}» إلى «${next.type}»`);
  if (next.hours != null) {
    track("hours", String(base.hours ?? ""), String(next.hours), `عدّل الأدمن ساعات الإذن من ${base.hours ?? 0} إلى ${next.hours}`);
  }
  const latest = edits.length ? edits.map((e) => e.note).filter(Boolean).join(" · ") : base.adminNote;
  return {
    ...base,
    ...next,
    requestedDays: base.requestedDays,
    requestedFrom: base.requestedFrom,
    requestedTo: base.requestedTo,
    requestedType: base.requestedType,
    requestedHours: next.requestedHours ?? base.requestedHours,
    adminEdits: edits,
    adminNote: latest,
  };
}

export function leaveAdminNoteText(row: LeaveRecord): string | null {
  if (row.adminNote?.trim()) return row.adminNote.trim();
  const edits = row.adminEdits || [];
  if (!edits.length) return null;
  return edits.map((e) => e.note || `${e.field}: ${e.from} → ${e.to}`).join(" · ");
}

export function leaveOriginalRequestLabel(row: LeaveRecord): string | null {
  if (row.requestedDays == null && !row.requestedFrom) return null;
  const sameDays = row.requestedDays == null || row.requestedDays === row.days;
  const sameFrom = !row.requestedFrom || row.requestedFrom === row.from;
  const sameTo = !row.requestedTo || row.requestedTo === row.to;
  if (sameDays && sameFrom && sameTo) return null;
  const days = row.requestedDays ?? row.days;
  return `طلب الموظف الأصلي: ${days} أيام (${row.requestedFrom || row.from} → ${row.requestedTo || row.to})`;
}

export const DEFAULT_LEAVES: LeaveRecord[] = [
  { id: 1, employeeId: "EMP-001", employeeName: "أحمد محمد علي", type: "سنوية", from: "2026-04-01", to: "2026-04-05", days: 5, status: "pending", reason: "رحلة عائلية", payType: "paid" },
  { id: 2, employeeId: "EMP-004", employeeName: "سارة محمد علي", type: "مرضية", from: "2026-03-28", to: "2026-03-29", days: 2, status: "approved", reason: "متابعة طبية", payType: "paid" },
  { id: 3, employeeId: "EMP-005", employeeName: "عمر حسين", type: "سنوية", from: "2026-04-10", to: "2026-04-15", days: 6, status: "pending", reason: "", payType: "paid" },
];

export function newLeaveId(): string {
  return `LV-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function leaveIdEq(left: unknown, right: unknown) {
  return String(left ?? "") === String(right ?? "");
}

export function loadLeaves(): LeaveRecord[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const p = JSON.parse(raw) as LeaveRecord[];
    if (!Array.isArray(p)) return [];
    return p.map((l) => {
      const type = l.type === "تأخير" ? "إذن" : l.type;
      return {
        ...l,
        type,
        employeeId: l.employeeId || "",
        reason: typeof l.reason === "string" ? l.reason : "",
        payType: l.payType === "unpaid" || l.payType === "deducted" ? l.payType : "paid",
        hours: typeof l.hours === "number" && l.hours > 0 ? l.hours : undefined,
        timerMinutes: typeof l.timerMinutes === "number" && l.timerMinutes > 0 ? l.timerMinutes : undefined,
        openTimer: Boolean(l.openTimer),
        fromTime: typeof l.fromTime === "string" && l.fromTime ? l.fromTime : undefined,
        toTime: typeof l.toTime === "string" && l.toTime ? l.toTime : undefined,
        category: l.category === "time_off" || isTimeOffLeaveName(type) ? "time_off" : "leave",
        requestedDays: typeof l.requestedDays === "number" ? l.requestedDays : undefined,
        requestedFrom: typeof l.requestedFrom === "string" ? l.requestedFrom : undefined,
        requestedTo: typeof l.requestedTo === "string" ? l.requestedTo : undefined,
        requestedType: typeof l.requestedType === "string" ? l.requestedType : undefined,
        requestedHours: typeof l.requestedHours === "number" ? l.requestedHours : undefined,
        usedHours: typeof l.usedHours === "number" ? l.usedHours : undefined,
        returnedHours: typeof l.returnedHours === "number" ? l.returnedHours : undefined,
        adminEdits: Array.isArray(l.adminEdits) ? l.adminEdits : undefined,
        adminNote: typeof l.adminNote === "string" ? l.adminNote : undefined,
      };
    });
  } catch {
    return [];
  }
}

export function saveLeaves(rows: LeaveRecord[]) {
  const ts = Date.now();
  const stamped = rows.map((row) => {
    const snap = withLeaveSnapshot(row);
    return {
      ...snap,
      id: snap.id || newLeaveId(),
      updatedAtMs: ts,
    };
  });
  if (stamped.length > 0) markSystemDataActive();
  unmarkTombstoneIds(KEY, [
    ...stamped.map((row) => String(row.id)),
    "1",
    "2",
    "3",
    "4",
    "5",
    "6",
  ]);
  localStorage.setItem(KEY, JSON.stringify(stamped));
  try {
    window.setTimeout(() => {
      try {
        window.dispatchEvent(new Event(ERP_LEAVES_CHANGED_EVENT));
      } catch {
        /* ignore */
      }
    }, 0);
  } catch {
    /* ignore */
  }
}

export function persistLeaves(rows: LeaveRecord[]) {
  saveLeaves(rows);
  pinLocalSyncKey(LEAVES_KEY);
  void flushCloudSyncNow().catch(() => {});
}
