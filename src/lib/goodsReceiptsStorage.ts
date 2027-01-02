import { markSystemDataActive } from "@/lib/systemDataBackup";
import { loadPurchaseInvoiceRows } from "@/lib/purchaseInvoicesStorage";
import { loadReceipts } from "@/lib/receiptsStorage";
import type { ReceiptRow } from "@/lib/receiptsStorage";
import { readBusinessRaw, writeBusinessRaw } from "@/lib/erpStore";

const KEY = "erp_goods_receipts_v1";

export type GoodsReceiptAllocation = {
  employeeName: string;
  qty: number;
};

export type GoodsReceiptLine = {
  key: string;
  productId?: string;
  sku?: string;
  name: string;
  unit?: string;
  invoiceQty: number;
  allocations: GoodsReceiptAllocation[];
};

export type GoodsReceiptRow = {
  id: string;
  date: string;
  invoiceVoucherId: string;
  purchaseInvoiceRef?: string;
  warehouseName: string;
  warehouseManager: string;
  employees: string[];
  lines: GoodsReceiptLine[];
  status: string;
};

export function splitEmployeeNames(raw?: string): string[] {
  return String(raw || "")
    .split(/[,،|]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function productLineKey(it: {
  productId?: string;
  sku?: string;
  name?: string;
}): string {
  return String(it.productId || it.sku || it.name || "").trim();
}

function normalizeLine(line: Partial<GoodsReceiptLine>): GoodsReceiptLine {
  return {
    key: String(line.key || productLineKey(line) || "").trim(),
    productId: line.productId,
    sku: line.sku,
    name: String(line.name || "").trim() || "صنف",
    unit: line.unit || "قطعة",
    invoiceQty: Number(line.invoiceQty) || 0,
    allocations: Array.isArray(line.allocations)
      ? line.allocations.map((a) => ({
          employeeName: String(a.employeeName || "").trim(),
          qty: Math.max(0, Number(a.qty) || 0),
        })).filter((a) => a.employeeName)
      : [],
  };
}

function normalizeRow(r: Partial<GoodsReceiptRow>): GoodsReceiptRow {
  return {
    id: r.id ?? "",
    date: r.date ?? "",
    invoiceVoucherId: r.invoiceVoucherId ?? "",
    purchaseInvoiceRef: r.purchaseInvoiceRef,
    warehouseName: r.warehouseName ?? "",
    warehouseManager: r.warehouseManager ?? "",
    employees: Array.isArray(r.employees) ? r.employees.map((n) => String(n).trim()).filter(Boolean) : [],
    lines: Array.isArray(r.lines) ? r.lines.map(normalizeLine) : [],
    status: r.status ?? "pending",
  };
}

export function loadGoodsReceipts(): GoodsReceiptRow[] {
  try {
    const raw = readBusinessRaw(KEY);
    if (!raw) return [];
    const p = JSON.parse(raw) as Partial<GoodsReceiptRow>[];
    if (!Array.isArray(p)) return [];
    return p.map(normalizeRow);
  } catch {
    return [];
  }
}

export function saveGoodsReceipts(rows: GoodsReceiptRow[]) {
  if (rows.length > 0) markSystemDataActive();
  const serialized = JSON.stringify(rows.map(normalizeRow));
  if (readBusinessRaw(KEY) === serialized) return Promise.resolve(true);
  try {
    window.dispatchEvent(new Event("erp-goods-receipts-updated"));
  } catch {
    /* ignore */
  }
  return writeBusinessRaw(KEY, serialized);
}

export function nextGoodsReceiptId(rows: GoodsReceiptRow[]): string {
  let max = 0;
  for (const r of rows) {
    const m = /^GRN-(\d+)$/i.exec(r.id);
    if (m) max = Math.max(max, parseInt(m[1], 10));
  }
  return `GRN-${String(max + 1).padStart(3, "0")}`;
}

/** كميات استُلمت سابقاً لنفس إذن الفاتورة (بدون الإذن الحالي) */
export function previouslyReceivedByLine(
  voucherId: string,
  excludeId?: string
): Map<string, number> {
  const map = new Map<string, number>();
  if (!voucherId) return map;
  for (const row of loadGoodsReceipts()) {
    if (row.invoiceVoucherId !== voucherId) continue;
    if (excludeId && row.id === excludeId) continue;
    for (const line of row.lines) {
      const sum = line.allocations.reduce((s, a) => s + (Number(a.qty) || 0), 0);
      map.set(line.key, (map.get(line.key) || 0) + sum);
    }
  }
  return map;
}

export function buildLinesFromVoucher(voucher: ReceiptRow): GoodsReceiptLine[] {
  const employees = splitEmployeeNames(voucher.receivedBy);
  const po = voucher.purchaseInvoiceRef
    ? loadPurchaseInvoiceRows().find((p) => p.id === voucher.purchaseInvoiceRef)
    : undefined;
  const items = po?.items?.length
    ? po.items
    : voucher.productName || voucher.productId
      ? [
          {
            productId: voucher.productId,
            sku: voucher.serialRef || undefined,
            name: voucher.productName || voucher.productId || "منتج",
            qty: Number(voucher.qty) || Number(voucher.items) || 0,
            unit: "قطعة",
          },
        ]
      : [];
  return items.map((it) => ({
    key: productLineKey(it),
    productId: it.productId,
    sku: it.sku,
    name: it.name,
    unit: it.unit || "قطعة",
    invoiceQty: Number(it.qty) || 0,
    allocations: employees.map((employeeName) => ({ employeeName, qty: 0 })),
  }));
}

export function draftGoodsReceipt(voucher: ReceiptRow, existing: GoodsReceiptRow[]): GoodsReceiptRow {
  return {
    id: nextGoodsReceiptId(existing),
    date: new Date().toISOString().split("T")[0],
    invoiceVoucherId: voucher.id,
    purchaseInvoiceRef: voucher.purchaseInvoiceRef,
    warehouseName: voucher.warehouseName,
    warehouseManager: voucher.warehouseManager,
    employees: splitEmployeeNames(voucher.receivedBy),
    lines: buildLinesFromVoucher(voucher),
    status: "pending",
  };
}

/** بعد اعتماد إذن الفاتورة يظهر تلقائي في قائمة إذن الاستلام */
export function ensureGoodsReceiptForVoucher(voucher: ReceiptRow): GoodsReceiptRow | null {
  if (voucher.status !== "completed") return null;
  const rows = loadGoodsReceipts();
  const existing = rows.find((r) => r.invoiceVoucherId === voucher.id);
  if (existing) return existing;
  const draft = draftGoodsReceipt(voucher, rows);
  saveGoodsReceipts([draft, ...rows]);
  return draft;
}

export function syncGoodsReceiptsFromConfirmedVouchers(vouchers: ReceiptRow[]): GoodsReceiptRow[] {
  let rows = loadGoodsReceipts();
  let changed = false;
  for (const voucher of vouchers.filter((v) => v.status === "completed")) {
    if (rows.some((r) => r.invoiceVoucherId === voucher.id)) continue;
    rows = [draftGoodsReceipt(voucher, rows), ...rows];
    changed = true;
  }
  if (changed) saveGoodsReceipts(rows);
  return rows;
}

export type EmployeeReceiptQtyLine = { sku?: string; name: string; qty: number };

function lineMatchesQty(line: GoodsReceiptLine, q: EmployeeReceiptQtyLine): boolean {
  const sku = String(q.sku || "").trim();
  const name = String(q.name || "").trim();
  if (sku && (line.sku === sku || line.key === sku || line.productId === sku)) return true;
  if (name && (line.name === name || line.key === name)) return true;
  return false;
}

/** يحدّث كمية الموظف في إذن الاستلام من غير ما يمسح كميات باقي الموظفين */
export function applyEmployeeReceiptQtys(
  voucherId: string,
  employeeName: string,
  qtys: EmployeeReceiptQtyLine[],
): GoodsReceiptRow | null {
  const name = String(employeeName || "").trim();
  if (!voucherId || !name) return null;
  let rows = loadGoodsReceipts();
  let row = rows.find((r) => r.invoiceVoucherId === voucherId);
  if (!row) {
    const voucher = loadReceipts([]).find((v) => v.id === voucherId);
    if (voucher) {
      const created = ensureGoodsReceiptForVoucher(voucher);
      if (created) {
        rows = loadGoodsReceipts();
        row = rows.find((r) => r.id === created.id);
      }
    }
  }
  if (!row || row.status === "completed") return row || null;
  const employees = row.employees.includes(name) ? row.employees : [...row.employees, name];
  const lines = row.lines.map((line) => {
    const match = qtys.find((q) => lineMatchesQty(line, q));
    if (!match) return line;
    const allocations = line.allocations.some((a) => a.employeeName === name)
      ? line.allocations.map((a) => (a.employeeName === name ? { ...a, qty: Math.max(0, Number(match.qty) || 0) } : a))
      : [...line.allocations, { employeeName: name, qty: Math.max(0, Number(match.qty) || 0) }];
    return { ...line, allocations };
  });
  const next: GoodsReceiptRow = { ...row, employees, lines };
  saveGoodsReceipts(rows.map((r) => (r.id === row!.id ? next : r)));
  return next;
}
