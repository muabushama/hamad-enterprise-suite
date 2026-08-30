import { isSeedDataDisabled, markSystemDataActive } from "@/lib/systemDataBackup";

const KEY = "erp_hr_tasks_v1";

export type HrTaskRow = {
  id: string;
  title: string;
  details: string;
  assigneeId: string;
  assigneeName: string;
  assigneeIds?: string[];
  assigneeNames?: string[];
  assignedBy: string;
  dueDate: string;
  priority: "high" | "medium" | "low";
  status: "pending" | "received" | "in_progress" | "completed";
  createdAt: string;
  receivedAt?: string;
  startedAt?: string;
  completedAt?: string;
  locationId?: string;
  locationName?: string;
  startLocationId?: string;
  startLocationName?: string;
  /** فرع / مكان ظهور في العنوان */
  branchId?: string;
  branchName?: string;
  warehouseId?: string;
  warehouseName?: string;
  /** نوع المهمة: مندوب | سائق | إداري | تشغيل | انتداب */
  taskType?: string;
  taskCategory?: "sales_rep" | "driver" | "admin" | "operation" | "secondment";
  isSecondment?: boolean;
  /** أماكن الانتداب (من مكان أو أكثر) */
  secondmentFromIds?: string[];
  secondmentFromNames?: string[];
  startAt?: string;
  endAt?: string;
  estimatedHours?: number;
};

export const DEFAULT_HR_TASKS: HrTaskRow[] = [
  {
    id: "TASK-001",
    title: "متابعة حضور فريق المخزن",
    details: "تجميع تقرير التأخير الأسبوعي وتسليمه للإدارة.",
    assigneeId: "EMP-005",
    assigneeName: "عمر حسين",
    assigneeIds: ["EMP-005", "EMP-002"],
    assigneeNames: ["عمر حسين", "محمود حسن إبراهيم"],
    assignedBy: "المدير العام",
    dueDate: "2026-04-20",
    priority: "high",
    status: "pending",
    createdAt: "2026-04-16",
    taskType: "تشغيل",
    startAt: "2026-04-18T09:00",
    endAt: "2026-04-18T13:00",
    estimatedHours: 4,
    locationName: "مخزن المحل الرئيسي",
    startLocationName: "مخزن المحل الرئيسي",
  },
];

export function loadHrTasks(fallback: HrTaskRow[] = DEFAULT_HR_TASKS): HrTaskRow[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return isSeedDataDisabled() ? [] : fallback;
    const parsed = JSON.parse(raw) as HrTaskRow[];
    return Array.isArray(parsed) ? parsed : isSeedDataDisabled() ? [] : fallback;
  } catch {
    return isSeedDataDisabled() ? [] : fallback;
  }
}

export function saveHrTasks(rows: HrTaskRow[]) {
  if (rows.length > 0) markSystemDataActive();
  localStorage.setItem(KEY, JSON.stringify(rows));
}

export function nextTaskId(rows: HrTaskRow[]): string {
  let max = 0;
  for (const r of rows) {
    const m = /^TASK-(\d+)$/i.exec(r.id);
    if (m) max = Math.max(max, parseInt(m[1], 10));
  }
  return `TASK-${String(max + 1).padStart(3, "0")}`;
}

export function taskAssigneeLabel(row: HrTaskRow): string {
  if (row.assigneeNames?.length) return row.assigneeNames.join("، ");
  return row.assigneeName;
}

export function taskVisibleToEmployee(row: HrTaskRow, employeeId: string): boolean {
  if (row.assigneeIds?.length) return row.assigneeIds.includes(employeeId);
  return row.assigneeId === employeeId;
}

/** ظهور المهمة لحساب موظف مرتبط بالفرع أو المخزن أو المكلّفين */
export function taskVisibleOnBranchOrWarehouse(
  row: HrTaskRow,
  opts: { branchName?: string; warehouseId?: string; employeeId?: string }
): boolean {
  if (opts.employeeId && taskVisibleToEmployee(row, opts.employeeId)) return true;
  if (opts.warehouseId && row.warehouseId === opts.warehouseId) return true;
  if (opts.branchName && row.branchName === opts.branchName) return true;
  return false;
}

