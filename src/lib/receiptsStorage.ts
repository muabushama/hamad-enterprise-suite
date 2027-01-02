import { DEFAULT_COLUMN_NAME } from "@/lib/warehouses";
import { isSeedDataDisabled, markSystemDataActive } from "@/lib/systemDataBackup";
import { readBusinessRaw, writeBusinessRaw } from "@/lib/erpStore";

const KEY = "erp_receipts_v1";

export type ReceiptRow = {
  id: string;
  date: string;
  supplier: string;
  countryOfOrigin: string;
  serialRef: string;
  /** ربط بفاتورة شراء (رقم PO) */
  purchaseInvoiceRef?: string;
  /** منتج كتالوج (استلام من إضافة منتج) */
  productId?: string;
  /** اسم المنتج للعرض */
  productName?: string;
  warehouseName: string;
  roomName: string;
  bayName: string;
  /** عمود داخل الباكية */
  columnName: string;
  shelfName: string;
  /** عدد الأصناف */
  items: number;
  /** الكمية المستلمة */
  qty?: number;
  receivedBy: string;
  warehouseManager: string;
  status: string;
};

export const DEFAULT_RECEIPTS: ReceiptRow[] = [
  {
    id: "REC-001",
    date: "2026-03-28",
    supplier: "Guangzhou Trading",
    countryOfOrigin: "الصين",
    serialRef: "SH-2026-8891",
    warehouseName: "مخزن المحل الرئيسي",
    roomName: "غرفة الاسكوترات",
    bayName: "باكية A",
    columnName: DEFAULT_COLUMN_NAME,
    shelfName: "A-01",
    items: 5,
    receivedBy: "محمد أحمد",
    warehouseManager: "خالد إبراهيم",
    status: "completed",
  },
  {
    id: "REC-002",
    date: "2026-03-25",
    supplier: "Istanbul Metals",
    countryOfOrigin: "تركيا",
    serialRef: "SH-2026-7700",
    warehouseName: "مخزن المكتب",
    roomName: "غرفة التخزين الرئيسية",
    bayName: "باكية D",
    columnName: DEFAULT_COLUMN_NAME,
    shelfName: "D-01",
    items: 3,
    receivedBy: "علي حسن",
    warehouseManager: "خالد إبراهيم",
    status: "pending",
  },
];

function normalizeReceipt(r: Partial<ReceiptRow> & { columnName?: string }): ReceiptRow {
  const col =
    typeof r.columnName === "string" && r.columnName.trim()
      ? r.columnName.trim()
      : DEFAULT_COLUMN_NAME;
  return {
    id: r.id ?? "",
    date: r.date ?? "",
    supplier: r.supplier ?? "",
    countryOfOrigin: r.countryOfOrigin ?? "",
    serialRef: r.serialRef ?? "",
    purchaseInvoiceRef: r.purchaseInvoiceRef,
    productId: r.productId,
    productName: r.productName,
    warehouseName: r.warehouseName ?? "",
    roomName: r.roomName ?? "",
    bayName: r.bayName ?? "",
    columnName: col,
    shelfName: r.shelfName ?? "",
    items: typeof r.items === "number" ? r.items : 0,
    qty: typeof r.qty === "number" ? r.qty : undefined,
    receivedBy: r.receivedBy ?? "",
    warehouseManager: r.warehouseManager ?? "",
    status: r.status ?? "pending",
  };
}

export function loadReceipts(fallback: ReceiptRow[] = DEFAULT_RECEIPTS): ReceiptRow[] {
  try {
    const raw = readBusinessRaw(KEY);
    if (!raw) return isSeedDataDisabled() ? [] : fallback;
    const p = JSON.parse(raw) as Partial<ReceiptRow>[];
    if (!Array.isArray(p)) return isSeedDataDisabled() ? [] : fallback;
    return p.map((row) => normalizeReceipt(row));
  } catch {
    return isSeedDataDisabled() ? [] : fallback;
  }
}

export function nextReceiptId(existing: ReceiptRow[] = loadReceipts([])): string {
  const used = new Set(existing.map((r) => r.id));
  let n = Date.now();
  let id = `REC-${n}`;
  while (used.has(id)) {
    n += 1;
    id = `REC-${n}`;
  }
  return id;
}

export function saveReceipts(rows: ReceiptRow[]) {
  if (rows.length > 0) markSystemDataActive();
  const serialized = JSON.stringify(rows.map((row) => normalizeReceipt(row)));
  if (readBusinessRaw(KEY) === serialized) return;
  try {
    void writeBusinessRaw(KEY, serialized);
  } catch (error) {
    console.warn("[receipts] failed to persist", error);
    throw error;
  }
  try {
    window.dispatchEvent(new Event("erp-receipts-updated"));
  } catch {
    /* ignore */
  }
}
