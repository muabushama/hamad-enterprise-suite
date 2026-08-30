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
};

export const DEFAULT_LEAVE_TYPES: LeaveTypeDef[] = [
  { id: "LT-annual", name: "سنوية", kind: "leave", deductsPay: false, defaultUnits: 1, active: true },
  { id: "LT-sick", name: "مرضية", kind: "leave", deductsPay: false, defaultUnits: 1, active: true },
  { id: "LT-unpaid", name: "بدون راتب", kind: "leave", deductsPay: true, defaultUnits: 1, active: true },
  { id: "LT-early", name: "انصراف مبكر", kind: "early_leave", deductsPay: true, defaultUnits: 1, active: true },
  { id: "LT-late", name: "تأخير", kind: "lateness", deductsPay: true, defaultUnits: 1, active: true },
];

export function loadLeaveTypes(fallback: LeaveTypeDef[] = DEFAULT_LEAVE_TYPES): LeaveTypeDef[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return isSeedDataDisabled() ? [] : fallback;
    const p = JSON.parse(raw) as LeaveTypeDef[];
    return Array.isArray(p) && p.length ? p : isSeedDataDisabled() ? [] : fallback;
  } catch {
    return isSeedDataDisabled() ? [] : fallback;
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
