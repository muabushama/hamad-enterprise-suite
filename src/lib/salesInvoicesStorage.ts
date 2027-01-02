import {
  loadSalesInvoices,
  saveSalesInvoices,
  type SalesInvoiceDoc,
} from "@/lib/commercialStorage";
import { markSystemDataActive } from "@/lib/systemDataBackup";
import { ERP_SYNC_TOMBSTONE_KEY, parseTombstoneMap } from "@/lib/cloudSyncMerge";
import { readBusinessRaw, writeBusinessRaw } from "@/lib/erpStore";

const ROWS_KEY = "erp_sales_invoice_rows_v1";
const PENDING_KEY = "erp_pending_sales_v1";

export type StoredInvoiceItem = {
  sku?: string;
  productId?: string;
  name: string;
  category?: string;
  serial?: string;
  qty: number;
  unit: string;
  price: string;
  total: string;
  /** سعر البيع المختار من قائمة المنتج */
  selectedSalePriceId?: string;
  salePriceLabel?: string;
  /** سعر الشراء/التكلفة المرجعي المختار */
  selectedPurchasePriceId?: string;
  purchasePriceLabel?: string;
  costPrice?: number;
  /** ملاحظة على هذا السطر */
  note?: string;
  /** خصم على هذا المنتج (مبلغ) */
  discount?: number;
  discountPct?: number;
  branch?: string;
  warehouse?: string;
  supplierCode?: string;
  /** جانب البيع إن وُجد */
  side?: "a" | "b" | "pair";
  sideKind?: string;
  colorId?: string;
  colorName?: string;
};

export type SalesInvoiceRow = {
  id: string;
  customerId?: string;
  customer: string;
  type: string;
  subtotal: number;
  discount: number;
  tax: number;
  /** الإجمالي على العميل كنص منسّق */
  amount: string;
  date: string;
  status: string;
  confirmed: boolean;
  items: number;
  salesperson: string;
  statement?: string;
  invoiceItems?: StoredInvoiceItem[];
  /** المدفوع نقداً عند الإنشاء (افتراضي 0 → غير مدفوعة) */
  paidAmount?: number;
  /** فائض الدفع المضاف لمحفظة العميل */
  overpayAmount?: number;
  /** الآجل المتبقي */
  creditAmount?: number;
  /** نسبة الخصم المحفوظة */
  discountPct?: number;
  /** فاتورة مرتجعة / عليها مرتجع */
  isReturn?: boolean;
  /** رقم المرتجع المرتبط */
  returnId?: string;
  /** رقم الفاتورة الأصلية إن كانت هذه فاتورة مرتجع */
  originalInvoiceId?: string;
  categoryMain?: string;
  category1?: string;
  category2?: string;
  brand?: string;
  originCountry?: string;
  /** فاتورة نقطة البيع مقابل فاتورة مبيعات عادية */
  channel?: "sales" | "pos";
  /** طريقة تحصيل نقطة البيع */
  paymentMethod?: "cash" | "card" | "bank";
  /** المبلغ المستلم من العميل (قبل الباقي) */
  tenderedAmount?: number;
  /** الباقي المرتجع للعميل */
  changeAmount?: number;
  branch?: string;
  warehouse?: string;
  /** حالة التجهيز عبر مهام الموظفين */
  preparationStatus?: "preparing" | "prepared";
  preparationTaskId?: string;
};

export const SALES_INVOICE_SEED_ROWS: SalesInvoiceRow[] = [
  {
    id: "INV-001",
    customerId: "C-001",
    customer: "شركة النور للتجارة",
    type: "جملة",
    subtotal: 39130,
    discount: 0,
    tax: 0,
    amount: "39,130",
    date: "2026-03-28",
    status: "paid",
    confirmed: true,
    items: 12,
    salesperson: "أحمد محمد",
  },
  {
    id: "INV-002",
    customerId: "C-002",
    customer: "مؤسسة الأمل",
    type: "نصف جملة",
    subtotal: 111739,
    discount: 0,
    tax: 0,
    amount: "111,739",
    date: "2026-03-27",
    status: "partial",
    confirmed: true,
    items: 25,
    salesperson: "محمود علي",
  },
];

export function loadSalesInvoiceRows(): SalesInvoiceRow[] {
  try {
    const raw = readBusinessRaw(ROWS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as SalesInvoiceRow[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function nextSalesInvoiceId(rows: SalesInvoiceRow[] = loadSalesInvoiceRows()): string {
  let max = 0;
  const consider = (id: string) => {
    const m = /^INV-(\d+)$/i.exec(id);
    if (m) max = Math.max(max, parseInt(m[1], 10));
  };
  for (const row of rows) consider(row.id);
  const dead = parseTombstoneMap(localStorage.getItem(ERP_SYNC_TOMBSTONE_KEY))[ROWS_KEY] || {};
  for (const id of Object.keys(dead)) consider(id);
  return `INV-${String(max + 1).padStart(3, "0")}`;
}

export function saveSalesInvoiceRows(rows: SalesInvoiceRow[]) {
  if (rows.length > 0) markSystemDataActive();
  return writeBusinessRaw(ROWS_KEY, JSON.stringify(rows));
}

export async function upsertSalesInvoiceRow(row: SalesInvoiceRow) {
  const rows = loadSalesInvoiceRows();
  await saveSalesInvoiceRows([row, ...rows.filter((r) => r.id !== row.id)]);
  await upsertSalesInvoiceDoc(row);
}

export function rowToDoc(row: SalesInvoiceRow): SalesInvoiceDoc {
  const total = row.subtotal - row.discount;
  const paid =
    row.paidAmount !== undefined
      ? Number(row.paidAmount) || 0
      : row.status === "paid"
        ? total
        : row.status === "partial"
          ? Math.round(total / 2)
          : 0;
  return {
    id: row.id,
    customer: row.customer,
    date: row.date,
    subtotal: row.subtotal,
    tax: 0,
    discount: row.discount,
    shipping: 0,
    extraExpenses: 0,
    total,
    paid,
    status:
      row.status === "returned"
        ? "cancelled"
        : ((row.status as SalesInvoiceDoc["status"]) || "unpaid"),
  };
}

/** مزامنة الفاتورة إلى مستندات التقارير */
export async function upsertSalesInvoiceDoc(row: SalesInvoiceRow) {
  const docs = loadSalesInvoices();
  const doc = rowToDoc(row);
  const idx = docs.findIndex((d) => d.id === row.id);
  if (idx >= 0) docs[idx] = doc;
  else docs.unshift(doc);
  await saveSalesInvoices(docs);
}

// ─── المبيعات المنتظرة / المسودات ───

export function loadPendingSales(): SalesInvoiceRow[] {
  try {
    const raw = readBusinessRaw(PENDING_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as SalesInvoiceRow[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function savePendingSales(rows: SalesInvoiceRow[]) {
  if (rows.length > 0) markSystemDataActive();
  return writeBusinessRaw(PENDING_KEY, JSON.stringify(rows));
}

// ─── تجهيز الفواتير عبر المهام ───

/** فواتير بيع مؤكدة يمكن إسناد تجهيزها */
export function invoicesAvailableForPrep(
  rows: SalesInvoiceRow[] = loadSalesInvoiceRows(),
  currentTaskId?: string,
): SalesInvoiceRow[] {
  return rows.filter(
    (r) =>
      r.confirmed &&
      !r.isReturn &&
      r.status !== "returned" &&
      (r.invoiceItems?.length ?? 0) > 0 &&
      (r.preparationStatus !== "preparing" || r.preparationTaskId === currentTaskId),
  );
}

export function searchInvoicesForPrep(rows: SalesInvoiceRow[], query: string): SalesInvoiceRow[] {
  const q = query.trim().toLowerCase();
  if (!q) return rows;
  return rows.filter((r) => r.id.toLowerCase().includes(q) || (r.customer || "").toLowerCase().includes(q));
}

/** لقطة البنود للعامل: الاسم والكود والكمية والوحدة والملاحظة فقط */
export function invoicePrepSnapshot(row: SalesInvoiceRow) {
  return (row.invoiceItems || []).map((it) => {
    const line: { name: string; sku?: string; qty: number; unit: string; note?: string } = {
      name: it.name,
      qty: Number(it.qty) || 0,
      unit: it.unit || "",
    };
    if (it.sku) line.sku = it.sku;
    if (it.note) line.note = it.note;
    return line;
  });
}

export function setInvoicePreparation(
  invoiceId: string,
  status: SalesInvoiceRow["preparationStatus"],
  taskId?: string,
) {
  const rows = loadSalesInvoiceRows();
  let changed = false;
  const next = rows.map((r) => {
    if (r.id !== invoiceId) return r;
    if (r.preparationStatus === status && r.preparationTaskId === taskId) return r;
    changed = true;
    const out: SalesInvoiceRow = { ...r, preparationStatus: status, preparationTaskId: status ? taskId : undefined };
    if (!status) {
      delete out.preparationStatus;
      delete out.preparationTaskId;
    }
    return out;
  });
  if (changed) saveSalesInvoiceRows(next);
}
