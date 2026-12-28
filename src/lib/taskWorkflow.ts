import {
  appendTaskActivityNote,
  confirmTaskStage,
  employeeEnteredReceiptQty,
  isInvoiceVoucherReceiptTask,
  receiptItemDisplayName,
  recordTaskArrival,
  returnTaskStage,
  setChecklistReceivedQty,
  stageActors,
  taskBehaviorOf,
  taskDisplayCode,
  TASK_STAGE_LABELS,
  type HrTaskRow,
  type TaskActor,
  type TaskApprovalStage,
} from "@/lib/hrTasksStorage";
import { applyEmployeeReceiptQtys } from "@/lib/goodsReceiptsStorage";
import { pushTaskNotifications, TASK_NOTIFY_ADMIN } from "@/lib/taskNotifications";
import { executeTaskTransferPermits } from "@/lib/taskTransfer";
import { setInvoicePreparation } from "@/lib/salesInvoicesStorage";

function recipientsForStage(row: HrTaskRow, stage: TaskApprovalStage): string[] {
  if (stage === "admin") return [TASK_NOTIFY_ADMIN];
  if (stage === "approved") return (row.members || []).map((m) => m.employeeId);
  return stageActors(row, stage);
}

function notifyStage(row: HrTaskRow, stage: TaskApprovalStage, title: string, body: string) {
  const code = taskDisplayCode(row);
  pushTaskNotifications(
    recipientsForStage(row, stage).map((to) => ({ taskId: row.id, taskCode: code, to, title, body })),
  );
}

/** إشعار أعضاء المهمة عند الإسناد */
export function notifyTaskAssigned(row: HrTaskRow) {
  const code = taskDisplayCode(row);
  pushTaskNotifications(
    (row.members || []).map((m) => ({
      taskId: row.id,
      taskCode: code,
      to: m.employeeId,
      title: `مهمة جديدة ${code}`,
      body: row.title,
    })),
  );
}

function replaceRow(rows: HrTaskRow[], row: HrTaskRow) {
  return rows.map((r) => (r.id === row.id ? row : r));
}

function syncReceiptQtysToGoodsReceipt(row: HrTaskRow, actor: TaskActor) {
  if (!isInvoiceVoucherReceiptTask(row) || !row.invoiceId) return;
  const name = row.members?.find((m) => m.employeeId === actor.id)?.name || actor.name;
  applyEmployeeReceiptQtys(
    row.invoiceId,
    name,
    (row.checklist || [])
      .filter((item) => employeeEnteredReceiptQty(item, actor.id))
      .map((item) => ({
        sku: item.sku,
        name: receiptItemDisplayName(item),
        qty: item.receivedBy![actor.id].qty,
      })),
  );
}

/** الموظف يكتب كمية اللي استلمه من صنف إذن الاستلام */
export function recordEmployeeReceiptQtyInRows(
  rows: HrTaskRow[],
  taskId: string,
  actor: TaskActor,
  itemId: string,
  qty: number | null,
): HrTaskRow[] {
  const row = rows.find((r) => r.id === taskId);
  if (!row) throw new Error("المهمة غير موجودة");
  const nextRow = setChecklistReceivedQty(row, itemId, actor, qty);
  syncReceiptQtysToGoodsReceipt(nextRow, actor);
  return replaceRow(rows, nextRow);
}

/** تأكيد المرحلة الحالية. عند اعتماد الأدمن ينفّذ النقل ويقفل تجهيز الفاتورة. */
export function confirmTaskInRows(
  rows: HrTaskRow[],
  taskId: string,
  actor: TaskActor,
  now = new Date(),
): { rows: HrTaskRow[]; advancedTo?: TaskApprovalStage } {
  const row = rows.find((r) => r.id === taskId);
  if (!row) throw new Error("المهمة غير موجودة");
  const stageBefore = row.approval?.stage;
  const behavior = taskBehaviorOf(row);
  if (stageBefore === "admin" && actor.isAdmin && behavior === "warehouse_transfer") {
    executeTaskTransferPermits(row);
  }
  const result = confirmTaskStage(row, actor, now);
  syncReceiptQtysToGoodsReceipt(result.row, actor);
  if (result.advancedTo === "approved" && behavior === "invoice_prep" && row.invoiceId) {
    setInvoicePreparation(row.invoiceId, "prepared", row.id);
  }
  if (result.advancedTo) {
    const code = taskDisplayCode(row);
    if (result.advancedTo === "approved") {
      notifyStage(result.row, "approved", `تم اعتماد المهمة ${code}`, row.title);
    } else {
      notifyStage(
        result.row,
        result.advancedTo,
        `المهمة ${code} بانتظار ${TASK_STAGE_LABELS[result.advancedTo]}`,
        `${actor.name}: تم ${stageBefore ? TASK_STAGE_LABELS[stageBefore] : "التنفيذ"}`,
      );
    }
  }
  return { rows: replaceRow(rows, result.row), advancedTo: result.advancedTo };
}

export function returnTaskInRows(
  rows: HrTaskRow[],
  taskId: string,
  actor: TaskActor,
  note: string,
  now = new Date(),
): { rows: HrTaskRow[]; returnedTo: TaskApprovalStage } {
  const row = rows.find((r) => r.id === taskId);
  if (!row) throw new Error("المهمة غير موجودة");
  const result = returnTaskStage(row, actor, note, now);
  notifyStage(result.row, result.returnedTo, `تم إرجاع المهمة ${taskDisplayCode(row)}`, `${actor.name}: ${note.trim()}`);
  return { rows: replaceRow(rows, result.row), returnedTo: result.returnedTo };
}

export function recordArrivalInRows(
  rows: HrTaskRow[],
  taskId: string,
  actor: TaskActor,
  coords: { lat: number; lng: number },
  now = new Date(),
): HrTaskRow[] {
  const row = rows.find((r) => r.id === taskId);
  if (!row) throw new Error("المهمة غير موجودة");
  const next = recordTaskArrival(row, actor, coords, now);
  const arrival = next.arrivals?.find((a) => a.employeeId === actor.id);
  const when = now.toLocaleString("ar-EG");
  const body = `${actor.name} وصل الساعة ${when} — الموقع ${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)}${
    arrival?.distanceMeters != null ? ` — يبعد ${arrival.distanceMeters} م عن لوكيشن التوصيل` : ""
  }`;
  const recipients = [
    TASK_NOTIFY_ADMIN,
    ...(next.members || []).filter((m) => m.role === "responsible").map((m) => m.employeeId),
  ];
  pushTaskNotifications(
    recipients.map((to) => ({
      taskId: next.id,
      taskCode: taskDisplayCode(next),
      to,
      title: `وصول إلى موقع التوصيل — ${taskDisplayCode(next)}`,
      body,
    })),
  );
  return replaceRow(rows, next);
}

/** ملاحظة من موظف في المهمة — توصل إشعار للأدمن */
export function addEmployeeTaskNote(
  rows: HrTaskRow[],
  taskId: string,
  author: { id: string; name: string },
  body: string,
): HrTaskRow[] {
  const text = body.trim();
  if (!text) return rows;
  const row = rows.find((r) => r.id === taskId);
  if (!row) return rows;
  const next = appendTaskActivityNote(rows, taskId, { authorId: author.id, authorName: author.name, body: text });
  pushTaskNotifications([
    {
      taskId,
      taskCode: taskDisplayCode(row),
      to: TASK_NOTIFY_ADMIN,
      title: `ملاحظة على المهمة ${taskDisplayCode(row)} من ${author.name}`,
      body: text,
    },
  ]);
  return next;
}
