import { isSeedDataDisabled, markSystemDataActive } from "@/lib/systemDataBackup";
import { readBusinessRaw, writeBusinessRaw } from "@/lib/erpStore";

const SALES_KEY = "erp_sales_invoices_v1";
const PURCHASES_KEY = "erp_purchase_invoices_v1";
const RETURNS_KEY = "erp_sales_returns_v1";

export type SalesInvoiceDoc = {
  id: string;
  customer: string;
  date: string;
  subtotal: number;
  tax: number;
  discount: number;
  shipping: number;
  extraExpenses: number;
  total: number;
  paid: number;
  status: "paid" | "partial" | "unpaid";
};

export type PurchaseInvoiceDoc = {
  id: string;
  supplier: string;
  date: string;
  subtotal: number;
  tax: number;
  discount: number;
  shipping: number;
  extraExpenses: number;
  total: number;
  paid: number;
  isImport: boolean;
  lines: { productCode: string; name: string; qty: number; unitPrice: number }[];
};

export type SalesReturnDoc = {
  id: string;
  invoiceId: string;
  amount: number;
  taxIncluded: number;
  date: string;
};

function loadKey<T>(key: string, seed: T[]): T[] {
  try {
    const raw = readBusinessRaw(key);
    if (!raw) {
      if (isSeedDataDisabled()) return [];
      void writeBusinessRaw(key, JSON.stringify(seed));
      return seed;
    }
    const parsed = JSON.parse(raw) as T[];
    return Array.isArray(parsed) ? parsed : isSeedDataDisabled() ? [] : seed;
  } catch {
    return isSeedDataDisabled() ? [] : seed;
  }
}

const SALES_SEED: SalesInvoiceDoc[] = [
  { id: "INV-001", customer: "شركة النور", date: "2026-03-28", subtotal: 39130, tax: 0, discount: 0, shipping: 500, extraExpenses: 0, total: 39630, paid: 39630, status: "paid" },
  { id: "INV-002", customer: "مؤسسة الأمل", date: "2026-03-27", subtotal: 111739, tax: 0, discount: 2000, shipping: 0, extraExpenses: 0, total: 109739, paid: 50000, status: "partial" },
];

const PURCHASES_SEED: PurchaseInvoiceDoc[] = [
  {
    id: "PO-001",
    supplier: "Guangzhou Trading",
    date: "2026-03-20",
    subtotal: 1200000,
    tax: 0,
    discount: 0,
    shipping: 15000,
    extraExpenses: 10000,
    total: 1225000,
    paid: 0,
    isImport: true,
    lines: [{ productCode: "A0196B", name: "BMX 20 COOR", qty: 220, unitPrice: 250 }],
  },
];

export function loadSalesInvoices(): SalesInvoiceDoc[] {
  return loadKey(SALES_KEY, SALES_SEED);
}

export function saveSalesInvoices(rows: SalesInvoiceDoc[]) {
  if (rows.length > 0) markSystemDataActive();
  return writeBusinessRaw(SALES_KEY, JSON.stringify(rows));
}

export function loadPurchaseInvoices(): PurchaseInvoiceDoc[] {
  return loadKey(PURCHASES_KEY, PURCHASES_SEED);
}

export function savePurchaseInvoices(rows: PurchaseInvoiceDoc[]) {
  if (rows.length > 0) markSystemDataActive();
  return writeBusinessRaw(PURCHASES_KEY, JSON.stringify(rows));
}

export function loadSalesReturns(): SalesReturnDoc[] {
  return loadKey(RETURNS_KEY, []);
}

export function saveSalesReturns(rows: SalesReturnDoc[]) {
  if (rows.length > 0) markSystemDataActive();
  return writeBusinessRaw(RETURNS_KEY, JSON.stringify(rows));
}

/** تكلفة شراء الوحدة بعد توزيع مصروفات الفاتورة (من الصور) */
export function allocateUnitLandedCost(
  lineValue: number,
  invoiceSubtotal: number,
  invoiceTotalWithExpenses: number
): number {
  if (invoiceSubtotal <= 0) return lineValue;
  return Math.round((lineValue * invoiceTotalWithExpenses) / invoiceSubtotal);
}
