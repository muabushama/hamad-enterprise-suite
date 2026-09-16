import { isSeedDataDisabled, markSystemDataActive } from "@/lib/systemDataBackup";
import { isTimeOffLeaveName } from "@/lib/leaveTypesStorage";

const KEY = "erp_leaves_v1";

export type LeaveRecord = {
  id: number;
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
  /** إجازة يوم كامل أو جزء من اليوم */
  category?: "leave" | "time_off";
};

export function leaveTimerLabel(row: Pick<LeaveRecord, "type" | "category" | "hours" | "timerMinutes" | "openTimer">): string | null {
  if (row.category !== "time_off" && !isTimeOffLeaveName(row.type)) return null;
  if (row.openTimer) return "تايمر مفتوح";
  const mins = row.timerMinutes || (row.hours ? Math.round(row.hours * 60) : 0);
  if (!mins) return "راحة";
  if (mins < 60) return `${mins} دقيقة`;
  const hours = mins / 60;
  return Number.isInteger(hours) ? `${hours} ساعة` : `${hours.toLocaleString("ar-EG", { maximumFractionDigits: 2 })} ساعة`;
}

export function isArchivedLeaveStatus(status: LeaveRecord["status"]): boolean {
  return status === "approved" || status === "rejected" || status === "postponed";
}

const initial: LeaveRecord[] = [
  { id: 1, employeeId: "EMP-001", employeeName: "أحمد محمد علي", type: "سنوية", from: "2026-04-01", to: "2026-04-05", days: 5, status: "pending", reason: "رحلة عائلية", payType: "paid" },
  { id: 2, employeeId: "EMP-004", employeeName: "سارة محمد علي", type: "مرضية", from: "2026-03-28", to: "2026-03-29", days: 2, status: "approved", reason: "متابعة طبية", payType: "paid" },
  { id: 3, employeeId: "EMP-005", employeeName: "عمر حسين", type: "سنوية", from: "2026-04-10", to: "2026-04-15", days: 6, status: "pending", reason: "", payType: "paid" },
];

export function loadLeaves(): LeaveRecord[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return isSeedDataDisabled() ? [] : initial;
    const p = JSON.parse(raw) as LeaveRecord[];
    if (!Array.isArray(p)) return isSeedDataDisabled() ? [] : initial;
    return p.map((l) => ({
      ...l,
      reason: typeof l.reason === "string" ? l.reason : "",
      payType:
        l.payType === "unpaid" || l.payType === "deducted" ? l.payType : "paid",
      hours: typeof l.hours === "number" && l.hours > 0 ? l.hours : undefined,
      timerMinutes: typeof l.timerMinutes === "number" && l.timerMinutes > 0 ? l.timerMinutes : undefined,
      openTimer: Boolean(l.openTimer),
      category: l.category === "time_off" || isTimeOffLeaveName(l.type) ? "time_off" : "leave",
    }));
  } catch {
    return isSeedDataDisabled() ? [] : initial;
  }
}

export function saveLeaves(rows: LeaveRecord[]) {
  if (rows.length > 0) markSystemDataActive();
  localStorage.setItem(KEY, JSON.stringify(rows));
}
