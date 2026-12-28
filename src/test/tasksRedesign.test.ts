import { beforeEach, describe, expect, it } from "vitest";
import {
  buildChecklist,
  confirmTaskStage,
  isTaskArchived,
  initialApproval,
  legacyAssigneeFields,
  loadHrTasks,
  nextTaskCodeForBranch,
  recordTaskArrival,
  returnTaskStage,
  saveHrTasks,
  taskVisibleToEmployee,
  toggleChecklistItem,
  validateTaskMembers,
  canTickChecklist,
  setChecklistReceivedQty,
  type HrTaskRow,
  type TaskActor,
  type TaskMember,
} from "@/lib/hrTasksStorage";
import { applyEmployeeReceiptQtys, loadGoodsReceipts, saveGoodsReceipts } from "@/lib/goodsReceiptsStorage";
import { invoicePrepSnapshot, type SalesInvoiceRow } from "@/lib/salesInvoicesStorage";
import { saveInventory, type InventoryItem } from "@/lib/inventoryStorage";
import { sumInventoryQty } from "@/lib/inventorySync";
import { loadWarehouses } from "@/lib/warehouses";
import { applyTransferOperationToTask, availableTransferOperations, completeTransferOperation, executeTaskTransferPermits, syncTaskTransferPermits } from "@/lib/taskTransfer";
import { loadTransfers, nextTransferIds, nextTransferOrderId, saveTransfers, type TransferRow } from "@/lib/transferStorage";
import { addEmployeeTaskNote, confirmTaskInRows, recordArrivalInRows } from "@/lib/taskWorkflow";
import { taskNotificationsFor } from "@/lib/taskNotifications";
import { parseLatLngFromMapsUrl } from "@/lib/attendanceGeo";

const members: TaskMember[] = [
  { employeeId: "EMP-R", name: "R", role: "responsible" },
  { employeeId: "EMP-A", name: "A", role: "assistant" },
  { employeeId: "EMP-W1", name: "W1", role: "worker" },
  { employeeId: "EMP-W2", name: "W2", role: "worker" },
];

const actor = (id: string): TaskActor => ({ id, name: id, isAdmin: false });
const admin: TaskActor = { id: "admin", name: "الأدمن", isAdmin: true };

function task(partial: Partial<HrTaskRow> = {}): HrTaskRow {
  const base: HrTaskRow = {
    id: "F1.1",
    code: "F1.1",
    title: "تنظيف المخزن",
    details: "",
    assignedBy: "admin",
    dueDate: "2026-01-01",
    priority: "medium",
    status: "pending",
    createdAt: "2026-01-01",
    ...legacyAssigneeFields(partial.members || members),
    members: partial.members || members,
    ...partial,
  };
  base.checklist = partial.checklist || buildChecklist(base);
  base.approval = partial.approval || initialApproval(base);
  return base;
}

function tickAll(row: HrTaskRow, who: TaskActor): HrTaskRow {
  return (row.checklist || []).reduce((r, item) => toggleChecklistItem(r, item.id, who, true), row);
}

beforeEach(() => {
  localStorage.clear();
});

describe("branch task codes", () => {
  it("numbers each branch independently", () => {
    const rows = [task({ id: "F1.1", code: "F1.1" }), task({ id: "F1.2", code: "F1.2" }), task({ id: "F2.1", code: "F2.1" })];
    expect(nextTaskCodeForBranch(rows, "F1")).toBe("F1.3");
    expect(nextTaskCodeForBranch(rows, "F2")).toBe("F2.2");
    expect(nextTaskCodeForBranch(rows, "F3")).toBe("F3.1");
  });

  it("does not reuse a deleted task code", () => {
    localStorage.setItem("erp_sync_tombstones_v1", JSON.stringify({ erp_hr_tasks_v1: { "F1.4": Date.now() } }));
    expect(nextTaskCodeForBranch([task({ id: "F1.1" })], "F1")).toBe("F1.5");
  });

  it("does not confuse F1 with F10", () => {
    expect(nextTaskCodeForBranch([task({ id: "F10.7", code: "F10.7" })], "F1")).toBe("F1.1");
  });

  it("falls back to TASK- when there is no branch code", () => {
    expect(nextTaskCodeForBranch([], "")).toBe("TASK-001");
  });
});

describe("members and roles", () => {
  it("requires exactly one responsible and allows any number of others", () => {
    expect(validateTaskMembers([])).toBeTruthy();
    expect(validateTaskMembers([{ employeeId: "E", name: "E", role: "worker" }])).toBeTruthy();
    expect(
      validateTaskMembers([
        { employeeId: "E1", name: "E1", role: "responsible" },
        { employeeId: "E2", name: "E2", role: "responsible" },
      ]),
    ).toBeTruthy();
    expect(validateTaskMembers([{ employeeId: "E", name: "E", role: "responsible" }])).toBeNull();
  });

  it("shows the task to every member", () => {
    const row = task();
    for (const m of members) expect(taskVisibleToEmployee(row, m.employeeId)).toBe(true);
    expect(taskVisibleToEmployee(row, "EMP-X")).toBe(false);
  });
});

describe("generated checklist", () => {
  it("builds one item per invoice line with no prices or customer", () => {
    const invoice = {
      id: "INV-010",
      customer: "عميل سري",
      confirmed: true,
      invoiceItems: [
        { name: "دراجة", sku: "B1", qty: 2, unit: "قطعة", price: "5000", total: "10000", costPrice: 4000 },
        { name: "خوذة", qty: 1, unit: "قطعة", price: "300", total: "300" },
      ],
    } as unknown as SalesInvoiceRow;
    const snapshot = invoicePrepSnapshot(invoice);
    const text = JSON.stringify(snapshot);
    expect(text).not.toMatch(/price|total|cost|5000|10000|عميل سري/i);
    const list = buildChecklist({ title: "t", details: "", taskCategory: "invoice_prep", invoiceId: "INV-010", invoicePrepSnapshot: snapshot });
    expect(list.map((i) => i.label)).toEqual(["دراجة — 2 قطعة", "خوذة — 1 قطعة"]);
  });

  it("builds transfer lines plus dispatch/receive steps", () => {
    const list = buildChecklist({
      title: "t",
      details: "",
      taskCategory: "warehouse_transfer",
      transferLines: [{ sku: "S1", productName: "صنف", qty: 3 }],
      transferFromName: "أ",
      transferToName: "ب",
    });
    expect(list.map((i) => i.label)).toEqual(["صنف — 3", "تم الصرف من أ", "تم الاستلام في ب"]);
  });

  it("splits general details by line and adds a delivery step", () => {
    const list = buildChecklist({
      title: "t",
      details: "- رص الرف 1\n- رص الرف 2",
      taskCategory: "general",
      deliveryLocationUrl: "https://maps.google.com/x",
    });
    expect(list.map((i) => i.label)).toEqual(["رص الرف 1", "رص الرف 2", "تم التسليم في موقع التوصيل"]);
    expect(buildChecklist({ title: "مهمة", details: "سطر واحد" }).map((i) => i.label)).toEqual(["تم تنفيذ: مهمة"]);
  });
});

describe("approval chain", () => {
  it("goes workers → assistants → responsible → admin → approved", () => {
    let row = task();
    expect(row.approval?.stage).toBe("workers");
    expect(() => confirmTaskStage(row, actor("EMP-W1"))).toThrow();
    row = tickAll(row, actor("EMP-W1"));
    row = confirmTaskStage(row, actor("EMP-W1")).row;
    expect(row.approval?.stage).toBe("workers");
    const second = confirmTaskStage(row, actor("EMP-W2"));
    expect(second.advancedTo).toBe("assistants");
    row = second.row;
    expect(row.actualMinutes).toBeGreaterThanOrEqual(0);
    expect(() => confirmTaskStage(row, actor("EMP-R"))).toThrow();
    row = confirmTaskStage(row, actor("EMP-A")).row;
    expect(row.approval?.stage).toBe("responsible");
    row = confirmTaskStage(row, actor("EMP-R")).row;
    expect(row.approval?.stage).toBe("admin");
    expect(() => confirmTaskStage(row, actor("EMP-R"))).toThrow();
    row = confirmTaskStage(row, admin).row;
    expect(row.approval?.stage).toBe("approved");
    expect(row.status).toBe("completed");
    expect(isTaskArchived(row)).toBe(true);
  });

  it("skips empty stages", () => {
    const row = task({ members: [{ employeeId: "EMP-R", name: "R", role: "responsible" }] });
    expect(row.approval?.stage).toBe("responsible");
    const ticked = tickAll(row, actor("EMP-R"));
    expect(confirmTaskStage(ticked, actor("EMP-R")).advancedTo).toBe("admin");
  });

  it("returns to the previous stage with a required note", () => {
    let row = tickAll(task(), actor("EMP-W1"));
    row = confirmTaskStage(row, actor("EMP-W1")).row;
    row = confirmTaskStage(row, actor("EMP-W2")).row;
    expect(() => returnTaskStage(row, actor("EMP-A"), " ")).toThrow();
    const back = returnTaskStage(row, actor("EMP-A"), "الرف 2 ناقص");
    expect(back.returnedTo).toBe("workers");
    expect(back.row.approval?.returnedNote).toBe("الرف 2 ناقص");
    expect(back.row.approval?.confirmedBy).toEqual([]);
  });
});

function invRow(sku: string, warehouseName: string, qty: number): InventoryItem {
  return {
    id: `ITM-${sku}-${warehouseName}`,
    productCode: sku,
    warehouseCode: "MK000",
    name: `صنف ${sku}`,
    category: "عام",
    origin: "—",
    warehouseName,
    roomName: "غير محدد",
    bayName: "غير محدد",
    columnName: "عمود 1",
    shelfName: "غير محدد",
    qty,
    unit: "قطعة",
    minQty: 0,
    status: "in_stock",
  };
}

describe("warehouse transfer tasks", () => {
  it("does not reuse a tombstoned transfer id", () => {
    localStorage.setItem("erp_sync_tombstones_v1", JSON.stringify({ erp_transfers_v1: { "TRF-001": Date.now() } }));
    expect(nextTransferIds(1, [])).toEqual(["TRF-002"]);
  });

  it("completes product details on a header-only transfer permit from the task", () => {
    const [from, to] = loadWarehouses();
    saveInventory([invRow("TR-8", from.name, 8)]);
    saveTransfers([
      {
        id: "TRF-080",
        item: "",
        sku: "",
        qty: 0,
        date: "2026-11-02",
        by: "",
        fromWarehouse: from.name,
        fromRoom: "غرفة",
        fromBay: "",
        fromShelf: "",
        toWarehouse: to.name,
        toRoom: "غرفة",
        toBay: "",
        toShelf: "",
        transferOrderId: "TO-080",
        permitStatus: "draft",
      },
    ]);
    expect(availableTransferOperations().some((op) => op.code === "TO-080")).toBe(true);
    const ids = completeTransferOperation("TO-080", {
      lines: [{ sku: "TR-8", productName: "صنف TR-8", qty: 3 }],
      handedByEmployeeName: "سامي",
    });
    expect(ids).toEqual(["TRF-080"]);
    const row = loadTransfers().find((t) => t.transferOrderId === "TO-080");
    expect(row?.item).toBe("صنف TR-8");
    expect(row?.qty).toBe(3);
    expect(row?.handedByEmployeeName).toBe("سامي");
  });

  it("picks an existing transfer permit by auto code for a warehouse-transfer task", () => {
    const [from, to] = loadWarehouses();
    saveInventory([invRow("TR-9", from.name, 8)]);
    const permit: TransferRow = {
      id: "TRF-090",
      item: "صنف TR-9",
      sku: "TR-9",
      qty: 3,
      date: "2026-11-02",
      by: "admin",
      fromWarehouse: from.name,
      fromRoom: "",
      fromBay: "",
      fromShelf: "",
      toWarehouse: to.name,
      toRoom: "",
      toBay: "",
      toShelf: "",
      transferOrderId: "TO-090",
      permitStatus: "draft",
    };
    saveTransfers([permit]);
    expect(nextTransferOrderId(loadTransfers())).toBe("TO-091");
    const ops = availableTransferOperations();
    expect(ops.some((op) => op.code === "TO-090")).toBe(true);
    const applied = applyTransferOperationToTask(task({ taskCategory: "warehouse_transfer" }), "TO-090");
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;
    expect(applied.task.transferOrderId).toBe("TO-090");
    expect(applied.task.transferPermitIds).toEqual(["TRF-090"]);
    expect(applied.task.transferFromWarehouseId).toBe(from.id);
    expect(applied.task.transferLines?.[0].qty).toBe(3);
  });

  it("moves stock only on admin approval, once", () => {
    const [from, to] = loadWarehouses();
    saveInventory([invRow("TR-1", from.name, 10)]);
    let row = task({
      taskCategory: "warehouse_transfer",
      members: [{ employeeId: "EMP-R", name: "R", role: "responsible" }],
      transferFromWarehouseId: from.id,
      transferToWarehouseId: to.id,
      transferLines: [{ sku: "TR-1", productName: "صنف TR-1", qty: 4 }],
    });
    row.transferPermitIds = syncTaskTransferPermits(row, "admin");
    expect(loadTransfers().filter((t) => row.transferPermitIds!.includes(t.id))[0].permitStatus).toBe("draft");
    expect(sumInventoryQty("TR-1", undefined, from.name)).toBe(10);

    row = confirmTaskStage(tickAll(row, actor("EMP-R")), actor("EMP-R")).row;
    expect(sumInventoryQty("TR-1", undefined, from.name)).toBe(10);
    saveHrTasks([row]);
    const approved = confirmTaskInRows(loadHrTasks([]), row.id, admin);
    expect(approved.advancedTo).toBe("approved");
    expect(sumInventoryQty("TR-1", undefined, from.name)).toBe(6);
    expect(sumInventoryQty("TR-1", undefined, to.name)).toBe(4);
    expect(executeTaskTransferPermits(row)).toBe(0);
    expect(sumInventoryQty("TR-1", undefined, from.name)).toBe(6);
  });

  it("blocks approval when stock is short", () => {
    const [from, to] = loadWarehouses();
    saveInventory([invRow("TR-2", from.name, 2)]);
    let row = task({
      taskCategory: "warehouse_transfer",
      members: [{ employeeId: "EMP-R", name: "R", role: "responsible" }],
      transferFromWarehouseId: from.id,
      transferToWarehouseId: to.id,
      transferLines: [{ sku: "TR-2", productName: "صنف TR-2", qty: 5 }],
    });
    row.transferPermitIds = syncTaskTransferPermits(row, "admin");
    row = confirmTaskStage(tickAll(row, actor("EMP-R")), actor("EMP-R")).row;
    expect(() => confirmTaskInRows([row], row.id, admin)).toThrow(/غير كافية/);
    expect(sumInventoryQty("TR-2", undefined, from.name)).toBe(2);
  });
});

describe("employee notes", () => {
  it("notifies the admin", () => {
    const row = task();
    const next = addEmployeeTaskNote([row], row.id, { id: "EMP-W1", name: "W1" }, "الرف مكسور");
    expect(next[0].activityNotes?.[0].body).toBe("الرف مكسور");
    const adminNotifs = taskNotificationsFor({ isAdmin: true });
    expect(adminNotifs).toHaveLength(1);
    expect(adminNotifs[0].body).toBe("الرف مكسور");
    expect(taskNotificationsFor({ isAdmin: false, employeeId: "EMP-W1" })).toHaveLength(0);
  });
});

describe("delivery arrival", () => {
  const destUrl = "https://www.google.com/maps/place/x/@30.044400,31.235700,17z";

  it("reads coordinates from a maps link", () => {
    expect(parseLatLngFromMapsUrl(destUrl)).toEqual({ lat: 30.0444, lng: 31.2357 });
  });

  it("blocks worker confirm and checklist until GPS arrival is recorded", () => {
    const row = task({
      taskCategory: "delivery",
      deliveryLocationUrl: destUrl,
    });
    expect(canTickChecklist(row, actor("EMP-W1"))).toBe(false);
    expect(() => confirmTaskStage(tickAll(row, actor("EMP-W1")), actor("EMP-W1"))).toThrow(/الوصول/);
    const arrived = recordTaskArrival(row, actor("EMP-W1"), { lat: 30.0445, lng: 31.2358 });
    expect(arrived.arrivals?.[0].employeeId).toBe("EMP-W1");
    expect(arrived.arrivals?.[0].mapsUrl).toContain("30.0445");
    expect(arrived.arrivals?.[0].distanceMeters).toBeGreaterThanOrEqual(0);
    expect(canTickChecklist(arrived, actor("EMP-W1"))).toBe(true);
    const ticked = tickAll(arrived, actor("EMP-W1"));
    expect(confirmTaskStage(ticked, actor("EMP-W1")).row.approval?.confirmedBy).toContain("EMP-W1");
  });

  it("notifies the admin and the responsible person", () => {
    const row = task({ taskCategory: "delivery", deliveryLocationUrl: destUrl });
    recordArrivalInRows([row], row.id, actor("EMP-W1"), { lat: 30.05, lng: 31.24 });
    const adminNotifs = taskNotificationsFor({ isAdmin: true });
    const respNotifs = taskNotificationsFor({ isAdmin: false, employeeId: "EMP-R" });
    expect(adminNotifs[0].title).toMatch(/وصول/);
    expect(respNotifs[0].body).toContain("EMP-W1");
    expect(respNotifs[0].body).toMatch(/30\.05/);
  });
});

describe("invoice voucher receipt qty", () => {
  function receiptTask(): HrTaskRow {
    return task({
      title: "استلام بضاعة — إذن فاتورة REC-010",
      details: "REC:REC-010",
      assignedBy: "إذن فاتورة",
      invoiceId: "REC-010",
      members: [
        { employeeId: "EMP-R", name: "R", role: "responsible" },
        { employeeId: "EMP-W1", name: "W1", role: "worker" },
        { employeeId: "EMP-W2", name: "W2", role: "worker" },
      ],
      checklist: [
        { id: "cl-1", label: "دراجة — 2 قطعة", name: "دراجة", qty: 2, unit: "قطعة", sku: "B1" },
        { id: "cl-2", label: "خوذة — 1 قطعة", name: "خوذة", qty: 1, unit: "قطعة", sku: "H1" },
      ],
    });
  }

  it("blocks confirm until the employee writes qty for every product", () => {
    let row = receiptTask();
    expect(() => confirmTaskStage(row, actor("EMP-W1"))).toThrow(/كمية/);
    row = setChecklistReceivedQty(row, "cl-1", actor("EMP-W1"), 1);
    expect(() => confirmTaskStage(row, actor("EMP-W1"))).toThrow(/كمية/);
    row = setChecklistReceivedQty(row, "cl-2", actor("EMP-W1"), 0);
    expect(confirmTaskStage(row, actor("EMP-W1")).row.approval?.confirmedBy).toContain("EMP-W1");
  });

  it("rejects qty above invoice qty", () => {
    expect(() => setChecklistReceivedQty(receiptTask(), "cl-1", actor("EMP-W1"), 3)).toThrow(/أكبر/);
  });

  it("does not erase another employee's qty", () => {
    let row = receiptTask();
    row = setChecklistReceivedQty(row, "cl-1", actor("EMP-W1"), 1);
    row = setChecklistReceivedQty(row, "cl-1", actor("EMP-W2"), 1);
    expect(row.checklist?.[0].receivedBy?.["EMP-W1"].qty).toBe(1);
    expect(row.checklist?.[0].receivedBy?.["EMP-W2"].qty).toBe(1);
  });

  it("writes employee qty into the goods receipt without wiping others", () => {
    saveGoodsReceipts([
      {
        id: "GRN-001",
        date: "2026-01-01",
        invoiceVoucherId: "REC-010",
        warehouseName: "م",
        warehouseManager: "R",
        employees: ["W1", "W2"],
        status: "pending",
        lines: [
          {
            key: "B1",
            sku: "B1",
            name: "دراجة",
            unit: "قطعة",
            invoiceQty: 2,
            allocations: [
              { employeeName: "W1", qty: 0 },
              { employeeName: "W2", qty: 1 },
            ],
          },
        ],
      },
    ]);
    applyEmployeeReceiptQtys("REC-010", "W1", [{ sku: "B1", name: "دراجة", qty: 1 }]);
    const row = loadGoodsReceipts()[0];
    expect(row.lines[0].allocations.find((a) => a.employeeName === "W1")?.qty).toBe(1);
    expect(row.lines[0].allocations.find((a) => a.employeeName === "W2")?.qty).toBe(1);
  });
});

describe("legacy tasks", () => {
  it("loads old tasks without the new fields", () => {
    localStorage.setItem(
      "erp_hr_tasks_v1",
      JSON.stringify([
        { id: "TASK-001", title: "قديمة", details: "", assigneeId: "E1", assigneeName: "E1", assignedBy: "a", dueDate: "2026-01-01", priority: "low", status: "pending", createdAt: "2026-01-01" },
      ]),
    );
    const rows = loadHrTasks([]);
    expect(rows[0].id).toBe("TASK-001");
    expect(taskVisibleToEmployee(rows[0], "E1")).toBe(true);
    expect(rows[0].approval).toBeUndefined();
  });
});
