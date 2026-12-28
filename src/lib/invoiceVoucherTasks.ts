import { loadEmployees, DEFAULT_EMPLOYEES } from "@/lib/employeesStorage";
import { loadWarehouses } from "@/lib/warehouses";
import {
  loadHrTasks,
  saveHrTasks,
  nextTaskId,
  initialApproval,
  legacyAssigneeFields,
  type HrTaskRow,
  type TaskMember,
} from "@/lib/hrTasksStorage";
import { notifyTaskAssigned } from "@/lib/taskWorkflow";
import { loadPurchaseInvoiceRows } from "@/lib/purchaseInvoicesStorage";
import { splitEmployeeNames } from "@/lib/goodsReceiptsStorage";
import type { ReceiptRow } from "@/lib/receiptsStorage";

function membersForVoucher(voucher: ReceiptRow): TaskMember[] {
  const employees = loadEmployees(DEFAULT_EMPLOYEES);
  const members: TaskMember[] = [];
  const manager = employees.find((e) => e.name === voucher.warehouseManager && e.status !== "inactive");
  if (manager) {
    members.push({ employeeId: manager.id, name: manager.name, role: "responsible" });
  }
  for (const name of splitEmployeeNames(voucher.receivedBy)) {
    const emp = employees.find((e) => e.name === name && e.status !== "inactive");
    if (!emp || members.some((m) => m.employeeId === emp.id)) continue;
    members.push({
      employeeId: emp.id,
      name: emp.name,
      role: members.some((m) => m.role === "responsible") ? "worker" : "responsible",
    });
  }
  if (members.length && !members.some((m) => m.role === "responsible")) {
    members[0] = { ...members[0], role: "responsible" };
  }
  return members;
}

function taskDetails(voucher: ReceiptRow): string {
  const po = voucher.purchaseInvoiceRef
    ? loadPurchaseInvoiceRows().find((p) => p.id === voucher.purchaseInvoiceRef)
    : undefined;
  const products = (po?.items || [])
    .map((it) => `• ${it.name} — ${it.qty} ${it.unit || "قطعة"}`)
    .join("\n");
  return [
    `REC:${voucher.id}`,
    `استلام بضاعة من إذن فاتورة ${voucher.id}`,
    voucher.purchaseInvoiceRef ? `فاتورة شراء: ${voucher.purchaseInvoiceRef}` : "",
    voucher.warehouseName ? `المخزن: ${voucher.warehouseName}` : "",
    voucher.warehouseManager ? `مسؤول المخزن: ${voucher.warehouseManager}` : "",
    products ? `الأصناف:\n${products}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

function checklistForVoucher(voucher: ReceiptRow): HrTaskRow["checklist"] {
  const po = voucher.purchaseInvoiceRef
    ? loadPurchaseInvoiceRows().find((p) => p.id === voucher.purchaseInvoiceRef)
    : undefined;
  const items = po?.items?.length
    ? po.items
    : voucher.productName
      ? [{ name: voucher.productName, sku: voucher.serialRef, qty: Number(voucher.qty) || 0, unit: "قطعة" }]
      : [];
  return items.map((it, i) => ({
    id: `cl-${voucher.id}-${i}`,
    label: `${it.name} — ${it.qty} ${it.unit || "قطعة"}`,
    name: it.name,
    qty: Number(it.qty) || undefined,
    unit: it.unit || "قطعة",
    sku: it.sku,
  }));
}

/** مهمة استلام بضاعة في حساب كل موظف معيّن على إذن الفاتورة */
export function upsertInvoiceVoucherTasks(voucher: ReceiptRow): boolean {
  const members = membersForVoucher(voucher);
  if (!members.length) return false;
  const tasks = loadHrTasks([]);
  const existing = tasks.find(
    (t) => t.invoiceId === voucher.id || String(t.details || "").includes(`REC:${voucher.id}`)
  );
  const warehouse = loadWarehouses().find((w) => w.name === voucher.warehouseName);
  const today = new Date().toISOString().split("T")[0];
  const id = existing?.id || nextTaskId(tasks);
  const base: HrTaskRow = {
    ...(existing || ({} as HrTaskRow)),
    id,
    code: existing?.code || id,
    title: `استلام بضاعة — إذن فاتورة ${voucher.id}`,
    details: taskDetails(voucher),
    ...legacyAssigneeFields(members),
    members,
    assignedBy: existing?.assignedBy || "إذن فاتورة",
    dueDate: voucher.date || today,
    priority: existing?.priority || "high",
    status: existing?.status || "pending",
    createdAt: existing?.createdAt || today,
    taskType: "تشغيل",
    taskCategory: "operation",
    warehouseId: warehouse?.id,
    warehouseName: voucher.warehouseName,
    warehouseIds: warehouse?.id ? [warehouse.id] : undefined,
    warehouseNames: voucher.warehouseName ? [voucher.warehouseName] : undefined,
    locationName: voucher.warehouseName,
    invoiceId: voucher.id,
    relatedPartyKind: "supplier",
    relatedPartyName: voucher.supplier,
    checklist: existing?.checklist?.length ? existing.checklist : checklistForVoucher(voucher),
    approval: existing?.approval || initialApproval({ members }),
  };
  if (!existing) {
    saveHrTasks([base, ...tasks]);
    notifyTaskAssigned(base);
    return true;
  }
  const prevIds = new Set((existing.members || []).map((m) => m.employeeId));
  saveHrTasks(tasks.map((t) => (t.id === existing.id ? base : t)));
  const newcomers = { ...base, members: members.filter((m) => !prevIds.has(m.employeeId)) };
  if (newcomers.members.length) notifyTaskAssigned(newcomers);
  return true;
}
