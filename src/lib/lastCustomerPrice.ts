import {
  loadSalesInvoiceRows,
  type SalesInvoiceRow,
  type StoredInvoiceItem,
} from "@/lib/salesInvoicesStorage";
import { loadCatalog, type CatalogProduct } from "@/lib/productCatalogStorage";

/** آخر بيع لنفس العميل لنفس المنتج */
export type LastCustomerSale = {
  price: number;
  date: string;
  invoiceId: string;
  unit?: string;
  qty?: number;
  /** اسم سعر البيع المستخدم وقتها (من قوائم الأسعار المسماة) */
  priceLabel?: string;
};

export type LastSaleProductRef = {
  productId?: string;
  sku?: string;
  name?: string;
};

export type LastSaleCustomerRef = {
  customerId?: string;
  customerName?: string;
};

function norm(v?: string | number): string {
  return String(v ?? "").trim().toLowerCase();
}

function toNumber(v?: string | number): number {
  if (typeof v === "number") return Number.isFinite(v) ? v : 0;
  return Number(String(v ?? "").replace(/,/g, "")) || 0;
}

function matchCatalogProduct(
  catalog: CatalogProduct[],
  ref: LastSaleProductRef
): CatalogProduct | undefined {
  const id = norm(ref.productId);
  const sku = norm(ref.sku);
  const name = norm(ref.name);
  return catalog.find((p) => {
    if (id && norm(p.id) === id) return true;
    if (sku && (norm(p.sku) === sku || norm(p.warehouseSku) === sku || norm(p.id) === sku)) {
      return true;
    }
    return Boolean(name) && norm(p.nameAr) === name;
  });
}

/** كل الأكواد التي قد تُخزَّن في سطر الفاتورة لنفس المنتج */
function productKeys(catalog: CatalogProduct[], ref: LastSaleProductRef): Set<string> {
  const keys = new Set<string>();
  const add = (v?: string) => {
    const n = norm(v);
    if (n) keys.add(n);
  };
  add(ref.productId);
  add(ref.sku);
  const p = matchCatalogProduct(catalog, ref);
  if (p) {
    add(p.id);
    add(p.sku);
    add(p.warehouseSku);
  }
  return keys;
}

function itemMatchesProduct(
  it: StoredInvoiceItem,
  keys: Set<string>,
  nameKey: string
): boolean {
  const sku = norm(it.sku);
  if (sku && keys.has(sku)) return true;
  return Boolean(nameKey) && norm(it.name) === nameKey;
}

function rowMatchesCustomer(row: SalesInvoiceRow, customer: LastSaleCustomerRef): boolean {
  const id = norm(customer.customerId);
  if (id && row.customerId) return norm(row.customerId) === id;
  const name = norm(customer.customerName);
  return Boolean(name) && norm(row.customer) === name;
}

/**
 * يبني دالة بحث سريعة لآخر سعر بيع لنفس العميل — تُحمَّل الفواتير والكتالوج مرة واحدة.
 * ترتيب الأحدث: التاريخ تنازلياً، وعند التساوي الأحدث إضافةً (الصفوف محفوظة الأحدث أولاً).
 */
export function createLastCustomerSaleFinder(opts: {
  customerId?: string;
  customerName?: string;
  /** استثناء الفاتورة الجارية تعديلها */
  excludeInvoiceId?: string;
  rows?: SalesInvoiceRow[];
}): (product: LastSaleProductRef) => LastCustomerSale | null {
  const { customerId, customerName, excludeInvoiceId } = opts;
  if (!customerId && !customerName) return () => null;

  let candidates: { row: SalesInvoiceRow; order: number }[] = [];
  let catalog: CatalogProduct[] = [];
  try {
    const rows = opts.rows ?? loadSalesInvoiceRows();
    candidates = rows
      .map((row, order) => ({ row, order }))
      .filter(({ row }) => {
        if (excludeInvoiceId && row.id === excludeInvoiceId) return false;
        if (row.isReturn || row.status === "returned") return false;
        if (!row.invoiceItems?.length) return false;
        return rowMatchesCustomer(row, { customerId, customerName });
      });
    catalog = loadCatalog([]);
  } catch {
    return () => null;
  }

  if (!candidates.length) return () => null;

  return (product: LastSaleProductRef) => {
    const keys = productKeys(catalog, product);
    const nameKey = norm(product.name);
    if (!keys.size && !nameKey) return null;

    let best: LastCustomerSale | null = null;
    let bestDate = "";
    let bestOrder = Number.POSITIVE_INFINITY;

    for (const { row, order } of candidates) {
      const hit = (row.invoiceItems || []).find((it) =>
        itemMatchesProduct(it, keys, nameKey)
      );
      if (!hit) continue;
      const price = toNumber(hit.price);
      if (price <= 0) continue;
      const date = String(row.date || "");
      const newer = date > bestDate || (date === bestDate && order < bestOrder);
      if (best && !newer) continue;
      bestDate = date;
      bestOrder = order;
      best = {
        price,
        date,
        invoiceId: row.id,
        unit: hit.unit || undefined,
        qty: Number(hit.qty) || undefined,
        priceLabel: hit.salePriceLabel || undefined,
      };
    }

    return best;
  };
}

/** آخر سعر بيع لنفس العميل لنفس المنتج (استدعاء مفرد) */
export function findLastCustomerSale(opts: {
  customerId?: string;
  customerName?: string;
  product: LastSaleProductRef;
  excludeInvoiceId?: string;
  rows?: SalesInvoiceRow[];
}): LastCustomerSale | null {
  const finder = createLastCustomerSaleFinder(opts);
  return finder(opts.product);
}

/** آخر سعر بيع للمنتج نفسه (أي عميل) */
export function findLastProductSale(opts: {
  product: LastSaleProductRef;
  excludeInvoiceId?: string;
  rows?: SalesInvoiceRow[];
}): LastCustomerSale | null {
  let candidates: { row: SalesInvoiceRow; order: number }[] = [];
  let catalog: CatalogProduct[] = [];
  try {
    const rows = opts.rows ?? loadSalesInvoiceRows();
    candidates = rows
      .map((row, order) => ({ row, order }))
      .filter(({ row }) => {
        if (opts.excludeInvoiceId && row.id === opts.excludeInvoiceId) return false;
        if (row.isReturn || row.status === "returned") return false;
        return Boolean(row.invoiceItems?.length);
      });
    catalog = loadCatalog([]);
  } catch {
    return null;
  }
  if (!candidates.length) return null;

  const keys = productKeys(catalog, opts.product);
  const nameKey = norm(opts.product.name);
  if (!keys.size && !nameKey) return null;

  let best: LastCustomerSale | null = null;
  let bestDate = "";
  let bestOrder = Number.POSITIVE_INFINITY;

  for (const { row, order } of candidates) {
    const hit = (row.invoiceItems || []).find((it) => itemMatchesProduct(it, keys, nameKey));
    if (!hit) continue;
    const price = toNumber(hit.price);
    if (price <= 0) continue;
    const date = String(row.date || "");
    const newer = date > bestDate || (date === bestDate && order < bestOrder);
    if (best && !newer) continue;
    bestDate = date;
    bestOrder = order;
    best = {
      price,
      date,
      invoiceId: row.id,
      unit: hit.unit || undefined,
      qty: Number(hit.qty) || undefined,
      priceLabel: hit.salePriceLabel || undefined,
    };
  }
  return best;
}
