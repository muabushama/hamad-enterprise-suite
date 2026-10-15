import { isSeedDataDisabled, markSystemDataActive } from "@/lib/systemDataBackup";

const KEY = "erp_hr_leave_types_v1";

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
};

export const DEFAULT_LEAVE_TYPES: LeaveTypeDef[] = [
  { id: "LT-leave", name: "إجازة", kind: "leave", deductsPay: false, defaultUnits: 1, active: true, employeeVisible: true },
  { id: "LT-annual", name: "سنوية", kind: "leave", deductsPay: false, defaultUnits: 1, active: true, employeeVisible: false },
  { id: "LT-sick", name: "مرضية", kind: "leave", deductsPay: false, defaultUnits: 1, active: true, employeeVisible: false },
  { id: "LT-unpaid", name: "بدون راتب", kind: "leave", deductsPay: true, defaultUnits: 1, active: true, employeeVisible: false },
  { id: "LT-work", name: "عمل", kind: "leave", deductsPay: false, defaultUnits: 1, active: true, employeeVisible: false },
  { id: "LT-break", name: "راحة", kind: "early_leave", deductsPay: false, defaultUnits: 1, active: true, employeeVisible: true },
  { id: "LT-temp", name: "مغادرة مؤقتة", kind: "early_leave", deductsPay: false, defaultUnits: 1, active: true, employeeVisible: true },
  { id: "LT-early", name: "انصراف مبكر", kind: "early_leave", deductsPay: false, defaultUnits: 1, active: true, employeeVisible: false },
  { id: "LT-mid", name: "انصراف منتصف اليوم", kind: "early_leave", deductsPay: false, defaultUnits: 1, active: true, employeeVisible: false },
  { id: "LT-late", name: "إذن", kind: "lateness", deductsPay: false, defaultUnits: 1, active: true, employeeVisible: true },
];

const BREAK_LEAVE_NAMES = new Set([
  "راحة",
  "مغادرة مؤقتة",
  "انصراف مبكر",
  "انصراف منتصف اليوم",
]);

const PERMISSION_LEAVE_NAMES = new Set(["إذن", "اذن", "تأخير"]);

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
  if (isPermissionLeaveName(t.name)) return { ...t, employeeVisible: true };
  if (typeof t.employeeVisible === "boolean") return t;
  return { ...t, employeeVisible: t.name === "إجازة" || t.name === "راحة" || t.name === "مغادرة مؤقتة" };
}

function normalizeStoredType(t: LeaveTypeDef): LeaveTypeDef {
  if (t.id === "LT-late" || t.name.trim() === "تأخير") {
    return { ...t, id: t.id || "LT-late", name: "إذن", kind: "lateness", employeeVisible: true };
  }
  if (t.name.trim() === "إذن" || t.name.trim() === "اذن") {
    return { ...t, name: "إذن", kind: t.kind || "lateness", employeeVisible: true };
  }
  return t;
}

function mergeCoreTypes(rows: LeaveTypeDef[]): LeaveTypeDef[] {
  const normalized = rows.map(normalizeStoredType);
  const byId = new Set(normalized.map((r) => r.id));
  const byName = new Set(normalized.map((r) => r.name));
  const extra = DEFAULT_LEAVE_TYPES.filter((d) => !byId.has(d.id) && !byName.has(d.name));
  return [...normalized, ...extra].map(withEmployeeVisible);
}

export function loadLeaveTypes(fallback: LeaveTypeDef[] = DEFAULT_LEAVE_TYPES): LeaveTypeDef[] {
  try {
    const raw = localStorage.getItem(KEY);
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
  if (rows.length > 0) markSystemDataActive();
  localStorage.setItem(KEY, JSON.stringify(rows));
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

export function employeeLeaveTypeNames(): string[] {
  const names = loadLeaveTypes()
    .filter((t) => t.active && t.employeeVisible && !isEmployeeHiddenLeaveName(t.name))
    .map((t) => (isPermissionLeaveName(t.name) ? "إذن" : t.name));
  return [...new Set(names)];
}
