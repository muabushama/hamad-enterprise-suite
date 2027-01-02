import {
  loadPurchaseInvoices,
  savePurchaseInvoices,
  type PurchaseInvoiceDoc,
} from "@/lib/commercialStorage";
import { markSystemDataActive } from "@/lib/systemDataBackup";
import type { AssemblyLine, NamedPrice, ProductSaleUnit } from "@/lib/productCatalogStorage";
import { readBusinessRaw, writeBusinessRaw } from "@/lib/erpStore";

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

export const PURCHASE_INVOICE_SEED_ROWS: PurchaseInvoiceRow[] = [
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

export function purchaseInvoiceKindOf(row: {
  invoiceKind?: string;
  shippingType?: string;
}): "local" | "import" {
  if (row.invoiceKind === "local" || row.invoiceKind === "import") return row.invoiceKind;
  return row.shippingType ? "import" : "local";
}

/** الفاتورة المصرية بالجنيه فقط — عملة المورد أو القيمة المخزّنة لا تغيّر ذلك */
export function resolvePurchaseInvoiceCurrency(
  kind: "local" | "import",
  storedCurrency?: string,
  supplierCurrency?: string,
): string {
  if (kind === "local") return "EGP";
  const c = String(storedCurrency || supplierCurrency || "USD")
    .trim()
    .toUpperCase();
  return c || "USD";
}

export function invoiceCurrencyTag(currency: string): string {
  const c = (currency || "EGP").trim().toUpperCase();
  return c === "EGP" ? "ج.م" : c;
}

export function formatInvoiceAmount(
  amount: number | string | null | undefined,
  currency: string,
): string {
  const n =
    typeof amount === "number" ? amount : Number(String(amount ?? "").replace(/,/g, ""));
  if (!Number.isFinite(n)) return `0 ${invoiceCurrencyTag(currency)}`;
  const c = (currency || "EGP").trim().toUpperCase();
  if (c === "EGP") {
    return `${Math.round(n).toLocaleString("ar-EG")} ج.م`;
  }
  const formatted = n.toLocaleString("en-US", {
    minimumFractionDigits: Number.isInteger(n) ? 0 : 2,
    maximumFractionDigits: 4,
  });
  return `${formatted} ${invoiceCurrencyTag(c)}`;
}

function parseMoney(v: number | string | null | undefined): number {
  if (v === undefined || v === null || v === "") return 0;
  const n = typeof v === "number" ? v : Number(String(v).replace(/,/g, ""));
  return Number.isFinite(n) ? n : 0;
}

/** عرض منفصل: مبلغ الفاتورة بعملتها، والجنيه لحساب المورد فقط عند وجود تحويل */
export function purchaseInvoiceMoneyView(row: PurchaseInvoiceRow): {
  kind: "local" | "import";
  currency: string;
  invoiceAmount: number;
  egpAmount: number;
  exchangeRate: number;
  showFx: boolean;
} {
  const kind = purchaseInvoiceKindOf(row);
  const currency = resolvePurchaseInvoiceCurrency(kind, row.currency);
  const foreign = parseMoney(row.amountForeign);
  const egpStored = parseMoney(row.amountEGP) || Number(row.subtotalEGP) || 0;
  if (currency === "EGP") {
    const invoiceAmount = foreign || egpStored;
    return {
      kind,
      currency: "EGP",
      invoiceAmount,
      egpAmount: invoiceAmount,
      exchangeRate: 1,
      showFx: false,
    };
  }
  const rate = Number(row.exchangeRate) || 0;
  return {
    kind,
    currency,
    invoiceAmount: foreign,
    egpAmount: egpStored || (rate ? Math.round(foreign * rate) : foreign),
    exchangeRate: rate,
    showFx: true,
  };
}

export function loadPurchaseInvoiceRows(): PurchaseInvoiceRow[] {
  try {
    const raw = readBusinessRaw(ROWS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as PurchaseInvoiceRow[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function savePurchaseInvoiceRows(rows: PurchaseInvoiceRow[]) {
  if (rows.length > 0) markSystemDataActive();
  return writeBusinessRaw(ROWS_KEY, JSON.stringify(rows));
}

export function loadPurchaseReturnRows(): PurchaseReturnRow[] {
  try {
    const raw = readBusinessRaw(RETURNS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as PurchaseReturnRow[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function savePurchaseReturnRows(rows: PurchaseReturnRow[]) {
  if (rows.length > 0) markSystemDataActive();
  return writeBusinessRaw(RETURNS_KEY, JSON.stringify(rows));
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
    isImport: purchaseInvoiceKindOf(row) === "import" && resolvePurchaseInvoiceCurrency(purchaseInvoiceKindOf(row), row.currency) !== "EGP",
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
