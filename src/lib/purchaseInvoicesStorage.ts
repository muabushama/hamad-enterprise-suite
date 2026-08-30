import {
  loadPurchaseInvoices,
  savePurchaseInvoices,
  type PurchaseInvoiceDoc,
} from "@/lib/commercialStorage";
import { isSeedDataDisabled, markSystemDataActive } from "@/lib/systemDataBackup";
import type { AssemblyLine, NamedPrice, ProductSaleUnit } from "@/lib/productCatalogStorage";

const ROWS_KEY = "erp_purchase_invoice_rows_v1";
const RETURNS_KEY = "erp_purchase_returns_rows_v1";

export type StoredPurchaseItem = {
  sku?: string;
  /** معرّف منتج الكتالوج */
  productId?: string;
  name: string;
  qty: number;
  unitPrice: number;
  /** موقع الاستلام الفعلي؛ يحدد لكل سطر شراء وليس للمنتج ككل */
  warehouseId?: string;
  warehouseName?: string;
  bayName?: string;
  shelfName?: string;
  roomName?: string;
  columnName?: string;
  salePrice?: number;
  /** مورد هذا السطر (قد يختلف عن المورد الرئيسي للفاتورة) */
  lineSupplierId?: string;
  lineSupplierName?: string;
  /** بادئة كود المورد */
  codePrefix?: string;
  /** كود المنتج عند المورد لهذا السطر */
  supplierProductCode?: string;
  /** اسم الصنف عند المورد */
  supplierProductName?: string;
  /** ملاحظات رابط المورد */
  supplierNotes?: string;
  brand?: string;
  brandPath?: string;
  brandId?: string;
  brandNodeIds?: string[];
  /** علامات متعددة لنفس المورد على سطر الشراء */
  brandLinks?: {
    brandId?: string;
    brandNodeIds?: string[];
    brand?: string;
    brandPath?: string;
  }[];
  unit?: string;
  originCountry?: string;
  cartonDetails?: string;
  cbm?: number;
  /** —— حقول منتج إضافية (من فورم إضافة منتج) —— */
  nameEn?: string;
  barcode?: string;
  barcodeType?: string;
  categoryId?: string;
  categoryPath?: string;
  saleUnits?: ProductSaleUnit[];
  unitPiece?: string;
  piecesPerUnit?: number;
  preferredUnit?: string;
  minQtyAlert?: number;
  description?: string;
  productStatement?: string;
  specs?: string;
  weight?: string;
  imageUrl?: string;
  imageUrl2?: string;
  pdfUrl?: string;
  showInSales?: boolean;
  notForSale?: boolean;
  productType?: "single" | "variant" | "combo";
  comboLines?: AssemblyLine[];
  defaultSalePrice?: number;
  defaultPurchasePrice?: number;
  tierPrices?: Record<string, number>;
  tierPurchasePrices?: Record<string, number>;
  multiPurchasePrices?: boolean;
  multiSalePrices?: boolean;
  purchasePrices?: NamedPrice[];
  salePrices?: NamedPrice[];
  selectedPurchasePriceId?: string;
  selectedSalePriceId?: string;
};

export type PurchaseInvoiceRow = {
  id: string;
  /** المورد الرئيسي (للسداد والتسميع المحاسبي) */
  supplierId?: string;
  supplier: string;
  /** كل الموردين المشاركين في أصناف الفاتورة */
  supplierIds?: string[];
  currency: string;
  /** سعر الصرف المستخدم عند التسميع (عملة → ج.م) */
  exchangeRate?: number;
  amountForeign: string;
  subtotalEGP: number;
  /** خصم إجمالي على الفاتورة (بنفس عملة الأصناف، ثم يُحوَّل للجنيه مع الإجمالي) */
  discount?: number;
  /** خصم إجمالي بالجنيه */
  discountEGP?: number;
  tax: number;
  amountEGP: string;
  date: string;
  shippingType: string;
  status: string;
  /** إجمالي المسدّد حتى الآن (ج.م) */
  paidAmount?: number;
  confirmed: boolean;
  statement?: string;
  items?: StoredPurchaseItem[];
  /** مصرية بدون نوع شحن، أو استيرادية */
  invoiceKind?: "local" | "import";
  branchId?: string;
  branchName?: string;
  mapsUrl?: string;
};

export type PurchaseReturnRow = {
  id: string;
  invoiceId: string;
  supplierId?: string;
  supplier: string;
  amount: number;
  tax: number;
  date: string;
  statement?: string;
  items?: StoredPurchaseItem[];
};

const SEED_ROWS: PurchaseInvoiceRow[] = [
  {
    id: "PO-001",
    supplierId: "SUP-001",
    supplier: "Guangzhou Trading Co.",
    currency: "USD",
    amountForeign: "25,000",
    subtotalEGP: 1225000,
    tax: 0,
    amountEGP: "1,225,000",
    date: "2026-03-20",
    shippingType: "FOB",
    status: "unpaid",
    confirmed: true,
    items: [{ sku: "MK126-PR001", name: "محرك كهربائي 5HP", qty: 220, unitPrice: 5568 }],
  },
];

export function loadPurchaseInvoiceRows(): PurchaseInvoiceRow[] {
  try {
    const raw = localStorage.getItem(ROWS_KEY);
    if (!raw) {
      if (isSeedDataDisabled()) return [];
      localStorage.setItem(ROWS_KEY, JSON.stringify(SEED_ROWS));
      return SEED_ROWS;
    }
    const parsed = JSON.parse(raw) as PurchaseInvoiceRow[];
    return Array.isArray(parsed) ? parsed : isSeedDataDisabled() ? [] : SEED_ROWS;
  } catch {
    return isSeedDataDisabled() ? [] : SEED_ROWS;
  }
}

export function savePurchaseInvoiceRows(rows: PurchaseInvoiceRow[]) {
  if (rows.length > 0) markSystemDataActive();
  localStorage.setItem(ROWS_KEY, JSON.stringify(rows));
}

export function loadPurchaseReturnRows(): PurchaseReturnRow[] {
  try {
    const raw = localStorage.getItem(RETURNS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as PurchaseReturnRow[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function savePurchaseReturnRows(rows: PurchaseReturnRow[]) {
  if (rows.length > 0) markSystemDataActive();
  localStorage.setItem(RETURNS_KEY, JSON.stringify(rows));
}

export function addPurchaseReturnRow(row: PurchaseReturnRow) {
  savePurchaseReturnRows([row, ...loadPurchaseReturnRows()]);
}

export function upsertPurchaseInvoiceDoc(row: PurchaseInvoiceRow) {
  const docs = loadPurchaseInvoices();
  const discount = Math.max(0, Number(row.discountEGP) || Number(row.discount) || 0);
  const total = Math.max(0, row.subtotalEGP - discount);
  const doc: PurchaseInvoiceDoc = {
    id: row.id,
    supplier: row.supplier,
    date: row.date,
    subtotal: row.subtotalEGP,
    tax: 0,
    discount,
    shipping: 0,
    extraExpenses: 0,
    total,
    paid: row.status === "paid" ? total : Number(row.paidAmount) || 0,
    isImport: row.currency !== "EGP",
    lines: (row.items || []).map((it) => ({
      productCode: it.supplierProductCode || it.sku || "",
      name: it.name,
      qty: it.qty,
      unitPrice: it.unitPrice,
    })),
  };
  const idx = docs.findIndex((d) => d.id === row.id);
  if (idx >= 0) docs[idx] = doc;
  else docs.unshift(doc);
  savePurchaseInvoices(docs);
}
