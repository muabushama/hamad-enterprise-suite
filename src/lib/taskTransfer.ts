import {
  findTransferOperation,
  groupTransferOperations,
  loadTransfers,
  saveTransfers,
  nextTransferIds,
  transferOperationCode,
  type TransferOperation,
  type TransferRow,
} from "@/lib/transferStorage";
import { sumInventoryQty, transferStockBetweenLocations } from "@/lib/inventorySync";
import { loadInventory } from "@/lib/inventoryStorage";
import { loadWarehouses, type Warehouse } from "@/lib/warehouses";
import { loadHrTasks, taskDisplayCode, type HrTaskRow, type TaskTransferLine } from "@/lib/hrTasksStorage";

export type WarehouseStockOption = { sku: string; productName: string; qty: number; unit: string };

/** أصناف مخزن معيّن مجمّعة بالكود — للاختيار في مهمة النقل */
export function stockOptionsForWarehouse(warehouseName: string): WarehouseStockOption[] {
  if (!warehouseName) return [];
  const map = new Map<string, WarehouseStockOption>();
  for (const it of loadInventory()) {
    if (it.warehouseName !== warehouseName) continue;
    const sku = it.productCode || it.id;
    const prev = map.get(sku);
    if (prev) prev.qty += Number(it.qty) || 0;
    else map.set(sku, { sku, productName: it.name, qty: Number(it.qty) || 0, unit: it.unit || "" });
  }
  return [...map.values()].filter((o) => o.qty > 0).sort((a, b) => a.productName.localeCompare(b.productName, "ar"));
}

export function transferShortages(fromWarehouseName: string, lines: TaskTransferLine[]): string[] {
  const needed = new Map<string, TaskTransferLine>();
  for (const line of lines) {
    const prev = needed.get(line.sku);
    needed.set(line.sku, prev ? { ...prev, qty: prev.qty + line.qty } : { ...line });
  }
  const out: string[] = [];
  for (const line of needed.values()) {
    const available = sumInventoryQty(line.sku, line.productName, fromWarehouseName);
    if (available < line.qty) out.push(`${line.productName}: المتاح ${available} والمطلوب ${line.qty}`);
  }
  return out;
}

function warehouseById(id?: string, list: Warehouse[] = loadWarehouses()) {
  return id ? list.find((w) => w.id === id) : undefined;
}

function warehouseByName(name?: string, list: Warehouse[] = loadWarehouses()) {
  const wanted = String(name || "").trim();
  if (!wanted) return undefined;
  return list.find((w) => w.name === wanted);
}

function permitIdsLinkedToOtherTasks(excludeTaskId?: string): Set<string> {
  const ids = new Set<string>();
  for (const task of loadHrTasks([])) {
    if (excludeTaskId && (task.id === excludeTaskId || task.code === excludeTaskId)) continue;
    for (const id of task.transferPermitIds || []) ids.add(id);
    if (task.transferPermitId) ids.add(task.transferPermitId);
  }
  return ids;
}

/** أذون مسودة/معتمدة لسه مش مربوطة بمهمة تانية — تظهر في فورم نقل المخازن */
export function availableTransferOperations(excludeTaskId?: string): TransferOperation[] {
  const linked = permitIdsLinkedToOtherTasks(excludeTaskId);
  const mine = excludeTaskId
    ? loadHrTasks([]).find((t) => t.id === excludeTaskId || t.code === excludeTaskId)
    : undefined;
  const myIds = new Set(mine?.transferPermitIds || []);
  if (mine?.transferPermitId) myIds.add(mine.transferPermitId);
  const allOps = groupTransferOperations();
  const available = allOps.filter((op) => {
    const isMine =
      Boolean(mine && (mine.transferOrderId === op.code || op.lines.some((l) => myIds.has(l.id))));
    if (isMine) return true;
    if (op.status === "cancelled") return false;
    const waitingDetails = op.lines.every((l) => !String(l.item || "").trim() || !(l.qty > 0));
    if (!waitingDetails && op.status === "executed") return false;
    return op.lines.every((l) => !linked.has(l.id));
  });
  return available;
}

export function transferLinesFromOperation(op: TransferOperation): TaskTransferLine[] {
  const merged = new Map<string, TaskTransferLine>();
  for (const line of op.lines) {
    if (!String(line.item || "").trim() || !(line.qty > 0)) continue;
    const sku = line.sku || line.id;
    const prev = merged.get(sku);
    if (prev) prev.qty += line.qty;
    else merged.set(sku, { sku, productName: line.item, qty: line.qty });
  }
  return [...merged.values()];
}

export function applyTransferOperationToTask(
  task: HrTaskRow,
  code: string,
): { ok: true; task: HrTaskRow; operation: TransferOperation } | { ok: false; error: string } {
  const op = findTransferOperation(code);
  if (!op) return { ok: false, error: "عملية النقل غير موجودة — أنشئ الإذن أولاً من صرف/استلام" };
  const warehouses = loadWarehouses();
  const from = warehouseByName(op.fromWarehouse, warehouses);
  const to = warehouseByName(op.toWarehouse, warehouses);
  if (!from || !to) return { ok: false, error: "مخازن إذن النقل غير موجودة في هيكل المخازن" };
  return {
    ok: true,
    operation: op,
    task: {
      ...task,
      transferOrderId: op.code,
      transferPermitIds: op.lines.map((l) => l.id),
      transferPermitId: op.lines[0]?.id,
      transferFromWarehouseId: from.id,
      transferToWarehouseId: to.id,
      transferLines: transferLinesFromOperation(op),
    },
  };
}

/** بعد اختيار إذن النقل في المهمة: تكتب الأصناف والكمية ومين سلّم/استلم على نفس الكود */
export function completeTransferOperation(
  code: string,
  input: {
    lines: TaskTransferLine[];
    by?: string;
    handedByEmployeeId?: string;
    handedByEmployeeName?: string;
    receivedByEmployeeId?: string;
    receivedByEmployeeName?: string;
  },
): string[] {
  const all = loadTransfers();
  const op = findTransferOperation(code, all);
  if (!op) return [];
  const template = op.lines[0];
  const others = all.filter((t) => transferOperationCode(t) !== code);
  const filled = input.lines.filter((l) => l.sku && l.qty > 0);
  if (!filled.length) return op.lines.map((l) => l.id);
  const ids = [...op.lines.map((l) => l.id)];
  const existing = [...others, ...op.lines];
  while (ids.length < filled.length) {
    ids.push(...nextTransferIds(1, existing.concat(ids.map((id) => ({ id } as TransferRow)))));
  }
  const rows: TransferRow[] = filled.map((line, i) => ({
    ...template,
    id: ids[i],
    item: line.productName,
    sku: line.sku,
    qty: line.qty,
    by: input.by || template.by,
    handedByEmployeeId: input.handedByEmployeeId,
    handedByEmployeeName: input.handedByEmployeeName,
    receivedByEmployeeId: input.receivedByEmployeeId,
    receivedByEmployeeName: input.receivedByEmployeeName,
    permitStatus: template.permitStatus === "executed" ? "executed" : "approved",
  }));
  saveTransfers([...rows, ...others]);
  return rows.map((r) => r.id);
}

/**
 * ينشئ أذون نقل (مسودة) للمهمة. لو المهمة عندها أذون مسودة قديمة تتستبدل،
 * والأذون المنفّذة لا تُلمس.
 */
export function syncTaskTransferPermits(task: HrTaskRow, by: string): string[] {
  const lines = (task.transferLines || []).filter((l) => l.sku && l.qty > 0);
  const all = loadTransfers();
  const existingIds = new Set(task.transferPermitIds || []);
  const executed = all.filter((t) => existingIds.has(t.id) && t.permitStatus === "executed");
  if (executed.length) return task.transferPermitIds || [];
  const kept = all.filter((t) => !existingIds.has(t.id));
  const from = warehouseById(task.transferFromWarehouseId);
  const to = warehouseById(task.transferToWarehouseId);
  if (!from || !to || !lines.length) {
    if (kept.length !== all.length) saveTransfers(kept);
    return [];
  }
  const ids = nextTransferIds(lines.length, all);
  const date = new Date().toISOString().split("T")[0];
  const code = taskDisplayCode(task);
  const rows: TransferRow[] = lines.map((line, i) => ({
    id: ids[i],
    item: line.productName,
    sku: line.sku,
    qty: line.qty,
    date,
    by,
    fromWarehouse: from.name,
    fromRoom: "",
    fromBay: "",
    fromShelf: "",
    toWarehouse: to.name,
    toRoom: "",
    toBay: "",
    toShelf: "",
    transferOrderId: code,
    permitStatus: "draft",
  }));
  saveTransfers([...rows, ...kept]);
  return ids;
}

/** تنفيذ أذون المهمة فعلياً (صرف من المصدر واستلام في الهدف). يرمي خطأ لو الكمية غير كافية. */
export function executeTaskTransferPermits(task: HrTaskRow): number {
  const ids = new Set(task.transferPermitIds || []);
  if (!ids.size) return 0;
  const all = loadTransfers();
  const pending = all.filter((t) => ids.has(t.id) && t.permitStatus !== "executed" && t.permitStatus !== "cancelled");
  if (!pending.length) return 0;
  const byWarehouse = new Map<string, TaskTransferLine[]>();
  for (const t of pending) {
    const list = byWarehouse.get(t.fromWarehouse) || [];
    list.push({ sku: t.sku || "", productName: t.item, qty: t.qty });
    byWarehouse.set(t.fromWarehouse, list);
  }
  const shortages = [...byWarehouse.entries()].flatMap(([wh, lines]) => transferShortages(wh, lines));
  if (shortages.length) throw new Error(`الكمية غير كافية للنقل — ${shortages.join("، ")}`);
  const warehouses = loadWarehouses();
  let done = 0;
  for (const t of pending) {
    const fromWh = warehouses.find((w) => w.name === t.fromWarehouse);
    const toWh = warehouses.find((w) => w.name === t.toWarehouse);
    transferStockBetweenLocations({
      sku: t.sku || "",
      productName: t.item,
      qty: t.qty,
      refId: t.id,
      date: new Date().toISOString().split("T")[0],
      from: { warehouseName: t.fromWarehouse, warehouseId: fromWh?.code },
      to: { warehouseName: t.toWarehouse, warehouseId: toWh?.code },
      note: `مهمة ${taskDisplayCode(task)} — إذن نقل ${t.id}`,
    });
    saveTransfers(loadTransfers().map((row) => (row.id === t.id ? { ...row, permitStatus: "executed" } : row)));
    done += 1;
  }
  return done;
}
