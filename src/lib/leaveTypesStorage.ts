import { flushCloudSyncNow, pinLocalSyncKey } from "@/lib/cloudSync";
import { addTombstoneIds, unmarkTombstoneIds } from "@/lib/cloudSyncMerge";
import { isSeedDataDisabled, markSystemDataActive } from "@/lib/systemDataBackup";
import { readBusinessRaw, writeBusinessRaw } from "@/lib/erpStore";

export const LEAVE_TYPES_KEY = "erp_hr_leave_types_v1";

const KEY = LEAVE_TYPES_KEY;

export type LeaveTypeKind = "leave" | "early_leave" | "lateness";

export type LeaveTypeDef = {
  id: string;
  name: string;
  kind: LeaveTypeKind;
  /** هل تخصم من الراتب */
  deductsPay?: boolean;
  /** أيام/ساعات افتراضية */
  defaultUnits?: number;
  notes?: string;
  active: boolean;
  /** يظهر للموظف في طلب الإجازة — الأنواع المصنفة للإدارة فقط */
  employeeVisible?: boolean;
  updatedAtMs?: number;
};

export const DEFAULT_LEAVE_TYPES: LeaveTypeDef[] = [
  { id: "LT-leave", name: "إجازة", kind: "leave", deductsPay: false, defaultUnits: 1, active: true, employeeVisible: true },
  { id: "LT-annual", name: "سنوية", kind: "leave", deductsPay: false, defaultUnits: 1, active: true, employeeVisible: false },
  { id: "LT-sick", name: "مرضية", kind: "leave", deductsPay: false, defaultUnits: 1, active: true, employeeVisible: false },
  { id: "LT-unpaid", name: "بدون راتب", kind: "leave", deductsPay: true, defaultUnits: 1, active: true, employeeVisible: false },
  { id: "LT-work", name: "عمل", kind: "leave", deductsPay: false, defaultUnits: 1, active: true, employeeVisible: false },
  { id: "LT-break", name: "راحة", kind: "early_leave", deductsPay: false, defaultUnits: 1, active: true, employeeVisible: true },
  { id: "LT-temp", name: "مغادرة مؤقتة", kind: "early_leave", deductsPay: false, defaultUnits: 1, active: true, employeeVisible: true },
  { id: "LT-early", name: "إذن شخصي", kind: "early_leave", deductsPay: false, defaultUnits: 1, active: true, employeeVisible: true },
  { id: "LT-mid", name: "إذن إداري", kind: "early_leave", deductsPay: false, defaultUnits: 1, active: true, employeeVisible: true },
  { id: "LT-medical", name: "إذن طبي", kind: "early_leave", deductsPay: false, defaultUnits: 1, active: true, employeeVisible: true },
  { id: "LT-late", name: "إذن", kind: "lateness", deductsPay: false, defaultUnits: 1, active: true, employeeVisible: true },
];

const BREAK_LEAVE_NAMES = new Set([
  "راحة",
  "مغادرة مؤقتة",
  "انصراف مبكر",
  "انصراف منتصف اليوم",
]);

const PERMISSION_LEAVE_NAMES = new Set([
  "إذن",
  "اذن",
  "تأخير",
  "إذن شخصي",
  "إذن إداري",
  "إذن طبي",
  "انصراف مبكر",
  "انصراف منتصف اليوم",
]);

export type LeaveRequestKind = "leave" | "permission";

/** أنواع للإدارة فقط — لا تظهر في طلب الموظف حتى لو كانت معلّمة ظاهرة */
const EMPLOYEE_HIDDEN_LEAVE_NAMES = new Set([
  "يخصم من الراتب",
  "بدون راتب",
  "ادارة العمل",
  "اداره العمل",
  "إدارة العمل",
  "عمل",
]);

export function isEmployeeHiddenLeaveName(name?: string): boolean {
  return EMPLOYEE_HIDDEN_LEAVE_NAMES.has((name || "").trim());
}

/** عارضة / خصم من الرصيد — في حساب الموظف اسمها «إجازة» */
export function isCasualBalanceLeaveName(name?: string): boolean {
  const n = (name || "").trim();
  if (!n) return false;
  if (n === "إجازة" || n === "اجازة") return true;
  if (n === "عارضة" || n === "عارضه") return true;
  return n.includes("رصيد الإجازات") || n.includes("رصيد الاجازات") || n.includes("من رصيد");
}

export function employeeLeaveTypeDisplayName(name?: string): string {
  const n = (name || "").trim();
  if (n === "تأخير" || n === "اذن") return "إذن";
  if (n === "انصراف مبكر") return "إذن شخصي";
  if (n === "انصراف منتصف اليوم") return "إذن إداري";
  if (isCasualBalanceLeaveName(n)) return "إجازة";
  return n;
}

export function requestKindOfType(name?: string, kind?: LeaveTypeKind): LeaveRequestKind {
  if (isCasualBalanceLeaveName(name) || kind === "leave") {
    if (isPermissionLeaveName(name) && kind !== "leave") return "permission";
    if (kind === "leave") return "leave";
    if (isCasualBalanceLeaveName(name)) return "leave";
  }
  if (kind === "early_leave" || kind === "lateness" || isPermissionLeaveName(name) || isBreakLeaveName(name)) {
    return "permission";
  }
  return "leave";
}

export function isPermissionLeaveName(name?: string): boolean {
  return PERMISSION_LEAVE_NAMES.has((name || "").trim());
}

export function isBreakLeaveName(name?: string): boolean {
  return BREAK_LEAVE_NAMES.has((name || "").trim());
}

export function isTimeOffLeaveName(name?: string): boolean {
  return isBreakLeaveName(name) || isPermissionLeaveName(name);
}

export function isTimeOffLeaveType(t: LeaveTypeDef): boolean {
  return t.kind === "early_leave" || t.kind === "lateness" || isTimeOffLeaveName(t.name);
}

function withEmployeeVisible(t: LeaveTypeDef): LeaveTypeDef {
  if (isEmployeeHiddenLeaveName(t.name)) return { ...t, employeeVisible: false };
  if (typeof t.employeeVisible === "boolean") return t;
  return { ...t, employeeVisible: t.name === "إجازة" || t.name === "راحة" || t.name === "مغادرة مؤقتة" || isPermissionLeaveName(t.name) };
}

function normalizeStoredType(t: LeaveTypeDef): LeaveTypeDef {
  const name = t.name.trim();
  if (name === "تأخير" || name === "اذن") {
    return { ...t, name: "إذن", kind: t.kind || "lateness" };
  }
  if (name === "انصراف مبكر") {
    return { ...t, name: "إذن شخصي", kind: "early_leave" };
  }
  if (name === "انصراف منتصف اليوم") {
    return { ...t, name: "إذن إداري", kind: "early_leave" };
  }
  return t;
}

function mergeCoreTypes(rows: LeaveTypeDef[]): LeaveTypeDef[] {
  return rows.map(normalizeStoredType).map(withEmployeeVisible);
}

export function loadLeaveTypes(fallback: LeaveTypeDef[] = DEFAULT_LEAVE_TYPES): LeaveTypeDef[] {
  try {
    const raw = readBusinessRaw(KEY);
    if (!raw) return isSeedDataDisabled() ? mergeCoreTypes([]) : fallback.map(withEmployeeVisible);
    const p = JSON.parse(raw) as LeaveTypeDef[];
    if (!Array.isArray(p) || !p.length) {
      return isSeedDataDisabled() ? mergeCoreTypes([]) : fallback.map(withEmployeeVisible);
    }
    return mergeCoreTypes(p);
  } catch {
    return isSeedDataDisabled() ? mergeCoreTypes([]) : fallback.map(withEmployeeVisible);
  }
}

export function saveLeaveTypes(rows: LeaveTypeDef[]) {
  const stamped = rows.map((row) => ({ ...row, updatedAtMs: row.updatedAtMs || Date.now() }));
  if (stamped.length > 0) markSystemDataActive();
  unmarkTombstoneIds(
    KEY,
    stamped.flatMap((row) => [row.id, row.name]),
  );
  void writeBusinessRaw(KEY, JSON.stringify(stamped));
}

export function persistLeaveTypes(rows: LeaveTypeDef[]) {
  const now = Date.now();
  saveLeaveTypes(rows.map((row) => ({ ...row, updatedAtMs: now })));
  pinLocalSyncKey(KEY);
  void flushCloudSyncNow().catch(() => {});
}

export function removeLeaveType(id: string, rows: LeaveTypeDef[] = loadLeaveTypes([])): LeaveTypeDef[] {
  const removed = rows.find((r) => r.id === id);
  const next = rows.filter((r) => r.id !== id);
  addTombstoneIds(KEY, [id, removed?.name || ""].filter(Boolean));
  persistLeaveTypes(next);
  return next;
}

export function nextLeaveTypeId(rows: LeaveTypeDef[]): string {
  let max = 0;
  for (const r of rows) {
    const m = /^LT-(\d+)$/i.exec(r.id);
    if (m) max = Math.max(max, parseInt(m[1], 10));
  }
  return `LT-${max + 1}`;
}

export function leaveTypeNames(kind?: LeaveTypeKind): string[] {
  return loadLeaveTypes()
    .filter((t) => t.active && (!kind || t.kind === kind))
    .map((t) => t.name);
}

export function employeeLeaveTypeNames(kind?: LeaveRequestKind): string[] {
  const names = loadLeaveTypes()
    .filter(
      (t) =>
        t.active &&
        t.employeeVisible &&
        !isEmployeeHiddenLeaveName(t.name) &&
        !isBreakLeaveName(t.name) &&
        (!kind || requestKindOfType(t.name, t.kind) === kind),
    )
    .map((t) => employeeLeaveTypeDisplayName(t.name));
  return [...new Set(names)];
}

export function leaveTypesForRequestKind(kind: LeaveRequestKind, forEmployee = false): LeaveTypeDef[] {
  return loadLeaveTypes().filter((t) => {
    if (!t.active) return false;
    if (isBreakLeaveName(t.name)) return false;
    if (forEmployee && (isEmployeeHiddenLeaveName(t.name) || t.employeeVisible === false)) return false;
    return requestKindOfType(t.name, t.kind) === kind;
  });
}
