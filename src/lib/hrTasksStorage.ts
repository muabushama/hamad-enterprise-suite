import { isSeedDataDisabled, markSystemDataActive } from "@/lib/systemDataBackup";
import { distanceMeters, mapsUrlFromLatLng, parseLatLngFromMapsUrl } from "@/lib/attendanceGeo";
import { ERP_SYNC_TOMBSTONE_KEY, parseTombstoneMap } from "@/lib/cloudSyncMerge";
import { readBusinessRaw, writeBusinessRaw } from "@/lib/erpStore";

const KEY = "erp_hr_tasks_v1";
export const HR_TASKS_CHANGED_EVENT = "erp-hr-tasks-updated";

export type TaskActivityNote = {
  id: string;
  authorId: string;
  authorName: string;
  at: string;
  body: string;
};

export type TaskBehavior = "general" | "warehouse_transfer" | "invoice_prep" | "delivery";

export type TaskMemberRole = "responsible" | "assistant" | "worker" | "secondment";

export type TaskMember = { employeeId: string; name: string; role: TaskMemberRole };

export type TaskReceivedQty = { qty: number; at: string };

export type TaskChecklistItem = {
  id: string;
  label: string;
  name?: string;
  qty?: number;
  unit?: string;
  sku?: string;
  /** employeeId → ISO time of the tick */
  checkedBy?: Record<string, string>;
  /** كمية الاستلام اللي كتبها كل موظف على الصنف */
  receivedBy?: Record<string, TaskReceivedQty>;
};

export type TaskApprovalStage = "workers" | "assistants" | "responsible" | "admin" | "approved";

export type TaskApprovalEvent = {
  stage: TaskApprovalStage;
  kind: "confirm" | "return" | "approve";
  actorId: string;
  actorName: string;
  at: string;
  note?: string;
};

export type TaskApproval = {
  stage: TaskApprovalStage;
  /** employeeIds (or "admin") that confirmed the current stage in the current cycle */
  confirmedBy: string[];
  returnedNote?: string;
  history: TaskApprovalEvent[];
};

/** بنود الفاتورة كما تظهر للعامل — بدون أي سعر أو بيانات عميل */
export type TaskArrival = {
  employeeId: string;
  employeeName: string;
  at: string;
  lat: number;
  lng: number;
  mapsUrl: string;
  destLat?: number;
  destLng?: number;
  distanceMeters?: number;
};

export type InvoicePrepLine = { name: string; sku?: string; qty: number; unit: string; note?: string };

export type TaskTransferLine = { sku: string; productName: string; qty: number };

export type HrTaskRow = {
  id: string;
  /** كود العرض: {كود الفرع}.N أو TASK-00N */
  code?: string;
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
  taskCategory?:
    | "sales_rep"
    | "driver"
    | "admin"
    | "operation"
    | "secondment"
    | "warehouse_transfer"
    | "general"
    | "invoice_prep"
    | "delivery";
  categoryId?: string;
  categoryName?: string;
  branchIds?: string[];
  branchNames?: string[];
  locationIds?: string[];
  locationNames?: string[];
  warehouseIds?: string[];
  warehouseNames?: string[];
  members?: TaskMember[];
  deliveryLocationUrl?: string;
  /** تسجيل وصول العمال إلى لوكيشن التوصيل */
  arrivals?: TaskArrival[];
  startedAtMs?: number;
  workersDoneAtMs?: number;
  actualMinutes?: number;
  checklist?: TaskChecklistItem[];
  approval?: TaskApproval;
  invoiceId?: string;
  invoicePrepSnapshot?: InvoicePrepLine[];
  transferLines?: TaskTransferLine[];
  transferPermitIds?: string[];
  transferFromWarehouseId?: string;
  transferToWarehouseId?: string;
  transferPermitId?: string;
  /** كود عملية النقل من أذون الصرف/الاستلام (TO-###) */
  transferOrderId?: string;
  activityNotes?: TaskActivityNote[];
  isSecondment?: boolean;
  /** أماكن الانتداب (من مكان أو أكثر) */
  secondmentFromIds?: string[];
  secondmentFromNames?: string[];
  startAt?: string;
  endAt?: string;
  estimatedHours?: number;
  relatedPartyKind?: "customer" | "supplier";
  relatedPartyId?: string;
  relatedPartyName?: string;
  updatedAtMs?: number;
};

export const HR_TASK_CATEGORIES: { value: NonNullable<HrTaskRow["taskCategory"]>; label: string }[] = [
  { value: "sales_rep", label: "مهام المناديب" },
  { value: "driver", label: "مهام السائقين" },
  { value: "admin", label: "مهام الإداريين" },
  { value: "operation", label: "تشغيل" },
  { value: "secondment", label: "انتداب" },
  { value: "warehouse_transfer", label: "نقل مخزن" },
];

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
    const raw = readBusinessRaw(KEY);
    if (!raw) return isSeedDataDisabled() ? [] : fallback;
    const parsed = JSON.parse(raw) as HrTaskRow[];
    return Array.isArray(parsed) ? parsed : isSeedDataDisabled() ? [] : fallback;
  } catch {
    return isSeedDataDisabled() ? [] : fallback;
  }
}

export function saveHrTasks(rows: HrTaskRow[]) {
  if (rows.length > 0) markSystemDataActive();
  const ts = Date.now();
  const stamped = rows.map((row) => ({ ...row, updatedAtMs: ts }));
  void writeBusinessRaw(KEY, JSON.stringify(stamped));
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(HR_TASKS_CHANGED_EVENT));
  }
}

function tombstonedTaskIds(): Set<string> {
  try {
    const dead = parseTombstoneMap(localStorage.getItem(ERP_SYNC_TOMBSTONE_KEY))[KEY] || {};
    return new Set(Object.keys(dead));
  } catch {
    return new Set();
  }
}

export function nextTaskId(rows: HrTaskRow[]): string {
  const dead = tombstonedTaskIds();
  let max = 0;
  const bump = (id: string) => {
    const m = /^TASK-(\d+)$/i.exec(id);
    if (m) max = Math.max(max, parseInt(m[1], 10));
  };
  for (const r of rows) bump(r.id);
  for (const id of dead) bump(id);
  let n = max + 1;
  let id = `TASK-${String(n).padStart(3, "0")}`;
  while (dead.has(id) || rows.some((r) => r.id === id)) {
    n += 1;
    id = `TASK-${String(n).padStart(3, "0")}`;
  }
  return id;
}

export const TASK_ROLE_LABELS: Record<TaskMemberRole, string> = {
  responsible: "مسؤول",
  assistant: "مساعد",
  worker: "عامل",
  secondment: "منتدب",
};

export function taskAssigneeLabel(row: HrTaskRow): string {
  if (row.members?.length) {
    return row.members.map((m) => `${m.name} (${TASK_ROLE_LABELS[m.role]})`).join("، ");
  }
  if (row.assigneeNames?.length) return row.assigneeNames.join("، ");
  return row.assigneeName;
}

export function taskVisibleToEmployee(row: HrTaskRow, employeeId: string): boolean {
  if (row.members?.some((m) => m.employeeId === employeeId)) return true;
  if (row.assigneeIds?.length) return row.assigneeIds.includes(employeeId);
  return row.assigneeId === employeeId;
}

export function taskDisplayCode(row: HrTaskRow): string {
  return row.code || row.id;
}

export function taskBehaviorOf(row: Pick<HrTaskRow, "taskCategory">): TaskBehavior {
  if (row.taskCategory === "warehouse_transfer") return "warehouse_transfer";
  if (row.taskCategory === "invoice_prep") return "invoice_prep";
  if (row.taskCategory === "delivery") return "delivery";
  return "general";
}

export function taskRoleOf(row: HrTaskRow, employeeId?: string): TaskMemberRole | undefined {
  if (!employeeId) return undefined;
  return row.members?.find((m) => m.employeeId === employeeId)?.role;
}

/** يحسب حقول الإسناد القديمة من قائمة الأعضاء حتى تعمل البوابة والتقارير الحالية */
export function legacyAssigneeFields(members: TaskMember[]) {
  const ordered = [
    ...members.filter((m) => m.role === "responsible"),
    ...members.filter((m) => m.role !== "responsible"),
  ];
  return {
    assigneeId: ordered[0]?.employeeId ?? "",
    assigneeName: ordered[0]?.name ?? "",
    assigneeIds: ordered.map((m) => m.employeeId),
    assigneeNames: ordered.map((m) => m.name),
  };
}

export function validateTaskMembers(members: TaskMember[]): string | null {
  const responsible = members.filter((m) => m.role === "responsible");
  if (responsible.length === 0) return "حدد مسؤول المهمة";
  if (responsible.length > 1) return "مسؤول المهمة واحد فقط";
  return null;
}

function escapeRegExp(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** {branchCode}.N — تسلسل مستقل لكل فرع ولا يعيد استخدام كود مهمة ممسوحة */
export function nextTaskCodeForBranch(rows: HrTaskRow[], branchCode: string): string {
  const prefix = branchCode.trim();
  if (!prefix) return nextTaskId(rows);
  const re = new RegExp(`^${escapeRegExp(prefix)}\\.(\\d+)$`, "i");
  const dead = tombstonedTaskIds();
  let max = 0;
  const bump = (value?: string) => {
    const m = value ? re.exec(value) : null;
    if (m) max = Math.max(max, parseInt(m[1], 10));
  };
  for (const r of rows) {
    bump(r.id);
    bump(r.code);
  }
  for (const id of dead) bump(id);
  let n = max + 1;
  const taken = (code: string) => dead.has(code) || rows.some((r) => r.id === code || r.code === code);
  while (taken(`${prefix}.${n}`)) n += 1;
  return `${prefix}.${n}`;
}

// ─── قائمة البنود (checkboxes) ───

type ChecklistSource = Pick<
  HrTaskRow,
  "title" | "details" | "taskCategory" | "invoiceId" | "invoicePrepSnapshot" | "transferLines" | "deliveryLocationUrl"
> & {
  transferFromName?: string;
  transferToName?: string;
  checklist?: TaskChecklistItem[];
};

export function buildChecklist(task: ChecklistSource): TaskChecklistItem[] {
  const behavior = taskBehaviorOf(task);
  const items: Omit<TaskChecklistItem, "id" | "checkedBy">[] = [];
  if (behavior === "invoice_prep") {
    for (const line of task.invoicePrepSnapshot || []) {
      items.push({ label: `${line.name} — ${line.qty} ${line.unit}`.trim(), qty: line.qty, unit: line.unit, sku: line.sku });
    }
    if (!items.length) items.push({ label: `تجهيز فاتورة ${task.invoiceId || ""}`.trim() });
  } else if (behavior === "warehouse_transfer") {
    for (const line of task.transferLines || []) {
      items.push({ label: `${line.productName} — ${line.qty}`, qty: line.qty, sku: line.sku });
    }
    if (task.transferFromName) items.push({ label: `تم الصرف من ${task.transferFromName}` });
    if (task.transferToName) items.push({ label: `تم الاستلام في ${task.transferToName}` });
  } else {
    const lines = (task.details || "")
      .split(/\r?\n/)
      .map((l) => l.replace(/^[\s\-•*\d.)]+/, "").trim())
      .filter(Boolean);
    if (lines.length > 1) lines.forEach((label) => items.push({ label }));
    else items.push({ label: `تم تنفيذ: ${task.title.trim()}` });
  }
  if (task.deliveryLocationUrl?.trim()) items.push({ label: "تم التسليم في موقع التوصيل" });

  const prevByLabel = new Map((task.checklist || []).map((c) => [c.label, c]));
  return items.map((item, i) => {
    const prev = prevByLabel.get(item.label);
    return {
      ...item,
      id: prev?.id || `ck-${i + 1}`,
      checkedBy: prev?.checkedBy || {},
      receivedBy: prev?.receivedBy,
    };
  });
}

export function isInvoiceVoucherReceiptTask(
  row: Pick<HrTaskRow, "invoiceId" | "details" | "title" | "assignedBy">,
): boolean {
  if (String(row.assignedBy || "") === "إذن فاتورة") return true;
  if (String(row.title || "").includes("استلام بضاعة")) return true;
  return String(row.details || "").includes("REC:");
}

export function isProductReceiptItem(item: TaskChecklistItem): boolean {
  return item.qty != null || Boolean(item.sku) || Boolean(item.name);
}

export function employeeEnteredReceiptQty(item: TaskChecklistItem, employeeId: string): boolean {
  return Boolean(item.receivedBy && Object.prototype.hasOwnProperty.call(item.receivedBy, employeeId));
}

export function missingReceiptQtys(row: HrTaskRow, employeeId: string): TaskChecklistItem[] {
  const list = row.checklist || [];
  const items = list.filter(isProductReceiptItem);
  const target = items.length ? items : list;
  return target.filter((item) => !employeeEnteredReceiptQty(item, employeeId));
}

export function receiptItemDisplayName(item: TaskChecklistItem): string {
  return (item.name || item.label.split("—")[0] || item.label).trim();
}

export function checklistItemDone(item: TaskChecklistItem): boolean {
  return Object.keys(item.checkedBy || {}).length > 0;
}

export function checklistProgress(row: HrTaskRow): { done: number; total: number } {
  const list = row.checklist || [];
  return { done: list.filter(checklistItemDone).length, total: list.length };
}

// ─── سلسلة التأكيد ───

const STAGE_ORDER: TaskApprovalStage[] = ["workers", "assistants", "responsible", "admin", "approved"];

export const TASK_STAGE_LABELS: Record<TaskApprovalStage, string> = {
  workers: "تنفيذ العمال",
  assistants: "تأكيد المساعدين",
  responsible: "تأكيد المسؤول",
  admin: "اعتماد الأدمن",
  approved: "معتمدة",
};

const STAGE_ROLE: Partial<Record<TaskApprovalStage, TaskMemberRole>> = {
  workers: "worker",
  assistants: "assistant",
  responsible: "responsible",
};

export function stageActors(row: Pick<HrTaskRow, "members">, stage: TaskApprovalStage): string[] {
  const role = STAGE_ROLE[stage];
  if (!role) return [];
  return (row.members || []).filter((m) => m.role === role).map((m) => m.employeeId);
}

function stageHasActors(row: Pick<HrTaskRow, "members">, stage: TaskApprovalStage): boolean {
  if (stage === "admin" || stage === "approved") return true;
  return stageActors(row, stage).length > 0;
}

export function firstApprovalStage(row: Pick<HrTaskRow, "members">): TaskApprovalStage {
  return STAGE_ORDER.find((s) => stageHasActors(row, s)) || "admin";
}

export function nextApprovalStage(row: Pick<HrTaskRow, "members">, stage: TaskApprovalStage): TaskApprovalStage {
  const idx = STAGE_ORDER.indexOf(stage);
  return STAGE_ORDER.slice(idx + 1).find((s) => stageHasActors(row, s)) || "approved";
}

export function previousApprovalStage(
  row: Pick<HrTaskRow, "members">,
  stage: TaskApprovalStage,
): TaskApprovalStage | undefined {
  const idx = STAGE_ORDER.indexOf(stage);
  return STAGE_ORDER.slice(0, idx)
    .reverse()
    .find((s) => s !== "admin" && s !== "approved" && stageHasActors(row, s));
}

export function initialApproval(row: Pick<HrTaskRow, "members">): TaskApproval {
  return { stage: firstApprovalStage(row), confirmedBy: [], history: [] };
}

/** أول مرحلة هي مرحلة تعليم البنود (العمال، أو المساعدين/المسؤول لو مفيش عمال) */
export function isChecklistStage(row: HrTaskRow): boolean {
  return !!row.approval && row.approval.stage === firstApprovalStage(row);
}

export type TaskActor = { id: string; name: string; isAdmin: boolean };

export function canActOnStage(row: HrTaskRow, actor: TaskActor): boolean {
  const stage = row.approval?.stage;
  if (!stage || stage === "approved") return false;
  if (stage === "admin") return actor.isAdmin;
  return stageActors(row, stage).includes(actor.id);
}

export function taskRequiresArrival(row: Pick<HrTaskRow, "taskCategory" | "deliveryLocationUrl">): boolean {
  return taskBehaviorOf(row) === "delivery" || Boolean(row.deliveryLocationUrl?.trim());
}

export function workerArrival(row: Pick<HrTaskRow, "arrivals">, employeeId?: string): TaskArrival | undefined {
  if (!employeeId) return undefined;
  return (row.arrivals || []).find((a) => a.employeeId === employeeId);
}

export function allRequiredArrivalsDone(row: HrTaskRow): boolean {
  if (!taskRequiresArrival(row)) return true;
  const workers = (row.members || []).filter((m) => m.role === "worker");
  const required = workers.length ? workers : (row.members || []).filter((m) => m.role === "responsible");
  return required.every((m) => workerArrival(row, m.employeeId));
}

export function canRecordArrival(row: HrTaskRow, actor: TaskActor): boolean {
  if (!taskRequiresArrival(row) || row.approval?.stage === "approved") return false;
  if (actor.isAdmin && !actor.id) return false;
  const role = taskRoleOf(row, actor.id);
  return role === "worker" || (!stageActors(row, "workers").length && role === "responsible");
}

export function canTickChecklist(row: HrTaskRow, actor: TaskActor): boolean {
  if (!isChecklistStage(row) || !canActOnStage(row, actor)) return false;
  if (taskRequiresArrival(row) && canRecordArrival(row, actor) && !workerArrival(row, actor.id)) return false;
  return true;
}

export function recordTaskArrival(
  row: HrTaskRow,
  actor: TaskActor,
  coords: { lat: number; lng: number },
  now = new Date(),
): HrTaskRow {
  if (!canRecordArrival(row, actor)) throw new Error("تسجيل الوصول للعامل في مهمة التوصيل فقط");
  if (!Number.isFinite(coords.lat) || !Number.isFinite(coords.lng)) {
    throw new Error("تعذر قراءة إحداثيات موقعك");
  }
  const dest = parseLatLngFromMapsUrl(row.deliveryLocationUrl || "");
  const arrival: TaskArrival = {
    employeeId: actor.id,
    employeeName: actor.name,
    at: now.toISOString(),
    lat: coords.lat,
    lng: coords.lng,
    mapsUrl: mapsUrlFromLatLng(coords.lat, coords.lng),
    destLat: dest?.lat,
    destLng: dest?.lng,
    distanceMeters: dest ? Math.round(distanceMeters(coords.lat, coords.lng, dest.lat, dest.lng)) : undefined,
  };
  const arrivals = [...(row.arrivals || []).filter((a) => a.employeeId !== actor.id), arrival];
  return {
    ...row,
    arrivals,
    receivedAt: row.receivedAt || now.toLocaleString("ar-EG"),
    startedAt: row.startedAt || now.toLocaleString("ar-EG"),
    startedAtMs: row.startedAtMs ?? now.getTime(),
    status: row.status === "pending" || row.status === "received" ? "in_progress" : row.status,
  };
}

export function toggleChecklistItem(
  row: HrTaskRow,
  itemId: string,
  actor: TaskActor,
  on: boolean,
  now = new Date(),
): HrTaskRow {
  if (!canTickChecklist(row, actor)) return row;
  const checklist = (row.checklist || []).map((item) => {
    if (item.id !== itemId) return item;
    const checkedBy = { ...(item.checkedBy || {}) };
    if (on) checkedBy[actor.id] = now.toISOString();
    else delete checkedBy[actor.id];
    return { ...item, checkedBy };
  });
  const startedAtMs = row.startedAtMs ?? (on ? now.getTime() : undefined);
  return {
    ...row,
    checklist,
    startedAtMs,
    startedAt: row.startedAt || (on ? now.toLocaleString("ar-EG") : row.startedAt),
    status: row.status === "pending" || row.status === "received" ? (on ? "in_progress" : row.status) : row.status,
  };
}

/** الموظف يكتب كمية اللي استلمه من الصنف. فاضية = لسه ما كتبش. صفر مسموح. */
export function setChecklistReceivedQty(
  row: HrTaskRow,
  itemId: string,
  actor: TaskActor,
  qty: number | null,
  now = new Date(),
): HrTaskRow {
  if (!canTickChecklist(row, actor)) throw new Error("لا يمكن تسجيل الكمية في هذه المرحلة");
  const item = (row.checklist || []).find((c) => c.id === itemId);
  if (!item) throw new Error("الصنف غير موجود في المهمة");
  if (qty != null) {
    if (!Number.isFinite(qty) || qty < 0) throw new Error("اكتب كمية صحيحة");
    const others = Object.entries(item.receivedBy || {})
      .filter(([id]) => id !== actor.id)
      .reduce((sum, [, v]) => sum + (Number(v.qty) || 0), 0);
    const invoiceQty = Number(item.qty);
    if (Number.isFinite(invoiceQty) && invoiceQty >= 0 && qty + others > invoiceQty + 0.0001) {
      throw new Error(
        `كمية «${receiptItemDisplayName(item)}» أكبر من كمية الفاتورة (${invoiceQty}${item.unit ? ` ${item.unit}` : ""})`,
      );
    }
  }
  const checklist = (row.checklist || []).map((entry) => {
    if (entry.id !== itemId) return entry;
    const receivedBy = { ...(entry.receivedBy || {}) };
    const checkedBy = { ...(entry.checkedBy || {}) };
    if (qty == null) {
      delete receivedBy[actor.id];
      delete checkedBy[actor.id];
    } else {
      receivedBy[actor.id] = { qty, at: now.toISOString() };
      checkedBy[actor.id] = now.toISOString();
    }
    return { ...entry, receivedBy, checkedBy };
  });
  const started = qty != null;
  return {
    ...row,
    checklist,
    startedAtMs: row.startedAtMs ?? (started ? now.getTime() : row.startedAtMs),
    startedAt: row.startedAt || (started ? now.toLocaleString("ar-EG") : row.startedAt),
    status:
      row.status === "pending" || row.status === "received" ? (started ? "in_progress" : row.status) : row.status,
  };
}

function withStage(row: HrTaskRow, stage: TaskApprovalStage, now: Date, event: TaskApprovalEvent): HrTaskRow {
  const approval: TaskApproval = {
    stage,
    confirmedBy: [],
    returnedNote: event.kind === "return" ? event.note : undefined,
    history: [...(row.approval?.history || []), event],
  };
  const next: HrTaskRow = { ...row, approval };
  const leavingFirst = row.approval?.stage === firstApprovalStage(row) && event.kind !== "return";
  if (event.kind === "return" && stage === firstApprovalStage(row)) {
    next.workersDoneAtMs = undefined;
  } else if (leavingFirst && !row.workersDoneAtMs) {
    next.workersDoneAtMs = now.getTime();
    const start = row.startedAtMs ?? now.getTime();
    next.actualMinutes = Math.max(0, Math.round((now.getTime() - start) / 60000));
  }
  if (stage === "approved") {
    next.status = "completed";
    next.completedAt = now.toLocaleString("ar-EG");
  } else if (next.status === "pending" || next.status === "received") {
    next.status = "in_progress";
  } else if (next.status === "completed") {
    next.status = "in_progress";
    next.completedAt = undefined;
  }
  return next;
}

/** تأكيد مرحلة؛ ترجع المهمة بعد التحديث والمرحلة الجديدة لو انتقلت */
export function confirmTaskStage(
  row: HrTaskRow,
  actor: TaskActor,
  now = new Date(),
): { row: HrTaskRow; advancedTo?: TaskApprovalStage } {
  const approval = row.approval;
  if (!approval || approval.stage === "approved") throw new Error("المهمة معتمدة بالفعل");
  if (!canActOnStage(row, actor)) throw new Error("ليست مرحلتك في هذه المهمة");
  if (taskRequiresArrival(row) && canRecordArrival(row, actor) && !workerArrival(row, actor.id)) {
    throw new Error("سجّل الوصول إلى موقع التوصيل أولاً (إذن الموقع مطلوب)");
  }
  if (isInvoiceVoucherReceiptTask(row) && isChecklistStage(row) && missingReceiptQtys(row, actor.id).length) {
    throw new Error("اكتب كمية كل منتج استلمته قبل التأكيد");
  }
  if (isChecklistStage(row)) {
    const { done, total } = checklistProgress(row);
    if (done < total) throw new Error("علّم كل البنود قبل التأكيد");
  }
  const stage = approval.stage;
  const event: TaskApprovalEvent = {
    stage,
    kind: stage === "admin" ? "approve" : "confirm",
    actorId: actor.isAdmin && stage === "admin" ? "admin" : actor.id,
    actorName: actor.name,
    at: now.toISOString(),
  };
  if (stage === "admin") {
    const advancedTo = nextApprovalStage(row, stage);
    return { row: withStage(row, advancedTo, now, event), advancedTo };
  }
  const confirmedBy = [...new Set([...approval.confirmedBy, actor.id])];
  const pending = stageActors(row, stage).filter((id) => !confirmedBy.includes(id));
  if (pending.length > 0) {
    return {
      row: { ...row, approval: { ...approval, confirmedBy, history: [...approval.history, event] } },
    };
  }
  const advancedTo = nextApprovalStage(row, stage);
  return { row: withStage(row, advancedTo, now, event), advancedTo };
}

/** إرجاع المهمة للمرحلة السابقة بملاحظة إلزامية */
export function returnTaskStage(
  row: HrTaskRow,
  actor: TaskActor,
  note: string,
  now = new Date(),
): { row: HrTaskRow; returnedTo: TaskApprovalStage } {
  const approval = row.approval;
  if (!approval || approval.stage === "approved") throw new Error("لا يمكن إرجاع مهمة معتمدة");
  if (!canActOnStage(row, actor)) throw new Error("ليست مرحلتك في هذه المهمة");
  if (!note.trim()) throw new Error("اكتب سبب الإرجاع");
  const returnedTo = previousApprovalStage(row, approval.stage);
  if (!returnedTo) throw new Error("لا توجد مرحلة سابقة للإرجاع إليها");
  const event: TaskApprovalEvent = {
    stage: approval.stage,
    kind: "return",
    actorId: actor.isAdmin && approval.stage === "admin" ? "admin" : actor.id,
    actorName: actor.name,
    at: now.toISOString(),
    note: note.trim(),
  };
  return { row: withStage(row, returnedTo, now, event), returnedTo };
}

/** الجدولة (يوم/ساعة التنفيذ) للعرض فقط — المهمة تظهر فور الإسناد. */
export function isTaskListedNow(_row: HrTaskRow, _now = Date.now()): boolean {
  return true;
}

/** المهام المنتهية تُعرض مؤرشفة وتفضل ظاهرة */
export function isTaskArchived(row: HrTaskRow): boolean {
  return row.status === "completed" || row.approval?.stage === "approved";
}

/** ظهور المهمة لحساب موظف مرتبط بالفرع أو المخزن أو المكلّفين */
export function taskVisibleOnBranchOrWarehouse(
  row: HrTaskRow,
  opts: { branchId?: string; branchName?: string; warehouseId?: string; employeeId?: string }
): boolean {
  if (opts.employeeId && taskVisibleToEmployee(row, opts.employeeId)) return true;
  if (opts.warehouseId && (row.warehouseId === opts.warehouseId || row.warehouseIds?.includes(opts.warehouseId))) {
    return true;
  }
  if (opts.branchId && (row.branchId === opts.branchId || row.branchIds?.includes(opts.branchId))) return true;
  if (opts.branchName && row.branchName === opts.branchName) return true;
  return false;
}

export function appendTaskActivityNote(
  rows: HrTaskRow[],
  taskId: string,
  note: Omit<TaskActivityNote, "id" | "at"> & { id?: string; at?: string },
): HrTaskRow[] {
  const id = note.id || `note-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  return rows.map((row) => {
    if (row.id !== taskId) return row;
    const existing = row.activityNotes || [];
    if (existing.some((n) => n.id === id)) return row;
    return {
      ...row,
      activityNotes: [
        ...existing,
        {
          id,
          authorId: note.authorId,
          authorName: note.authorName,
          at: note.at || new Date().toISOString(),
          body: note.body.trim(),
        },
      ],
    };
  });
}

export function transferWarehousesValid(fromId: string, toId: string): boolean {
  return Boolean(fromId && toId && fromId !== toId);
}

