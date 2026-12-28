/**
 * ربط الفواتير بالمخزون: صرف/إضافة.
 * الاستدعاءات idempotent — لا تُكرَّر إن وُجدت حركات لنفس المرجع.
 */
import {
  dispenseStock,
  getAvailableQty,
  getMovementsByRef,
  purgeStockMovementsByRef,
  receiveStock,
  reverseStockByRef,
  canonicalStockSku,
} from "@/lib/stockMovementsStorage";
import { getSellableQty } from "@/lib/salesHoldStorage";
import { isUnplacedLocation } from "@/lib/placementLocation";
import {
  loadCatalog,
  resolveSaleUnits,
  saveCatalog,
  sideLabels,
  type ProductSaleUnit,
  type ProductSideKey,
} from "@/lib/productCatalogStorage";
import { qtyInBasePieces } from "@/lib/unitPricing";
import { loadWarehouses } from "@/lib/warehouses";

export type InvoiceStockLine = {
  sku?: string;
  productId?: string;
  name: string;
  qty: number;
  unit?: string;
  saleUnits?: ProductSaleUnit[];
  warehouseId?: string;
  warehouseName?: string;
  bayName?: string;
  shelfName?: string;
  columnName?: string;
  roomName?: string;
  salePrice?: number;
  costPrice?: number;
  side?: ProductSideKey;
  sideKind?: string;
};

function applySideStockDelta(
  sideStock: { a: number; b: number } | undefined,
  side: ProductSideKey | undefined,
  qty: number
): { a: number; b: number } {
  const cur = { a: Math.max(0, sideStock?.a ?? 0), b: Math.max(0, sideStock?.b ?? 0) };
  if (!side || side === "pair") {
    return { a: Math.max(0, cur.a - qty), b: Math.max(0, cur.b - qty) };
  }
  if (side === "a") return { a: Math.max(0, cur.a - qty), b: cur.b };
  return { a: cur.a, b: Math.max(0, cur.b - qty) };
}

function assertSideStock(items: InvoiceStockLine[]) {
  const catalog = loadCatalog();
  for (const it of items) {
    if (!it.sideKind || !it.side || it.qty <= 0) continue;
    const p = catalog.find(
      (x) =>
        (it.productId && x.id === it.productId) ||
        (it.sku && (x.warehouseSku === it.sku || x.sku === it.sku || x.id === it.sku))
    );
    if (!p?.sideKind) continue;
    const labels = sideLabels(p.sideKind);
    const a = p.sideStock?.a ?? 0;
    const b = p.sideStock?.b ?? 0;
    if (it.side === "a" && a < it.qty) {
      throw new Error(`«${it.name}» — متاح ${labels.a}: ${a} فقط`);
    }
    if (it.side === "b" && b < it.qty) {
      throw new Error(`«${it.name}» — متاح ${labels.b}: ${b} فقط`);
    }
    if (it.side === "pair" && (a < it.qty || b < it.qty)) {
      throw new Error(
        `«${it.name}» — الجوز يحتاج ${it.qty} من كل جانب (متاح ${labels.a}: ${a} / ${labels.b}: ${b})`
      );
    }
  }
}

function matchCatalogProduct(
  p: { id: string; sku?: string; warehouseSku?: string },
  it: InvoiceStockLine
) {
  return (
    (it.productId && it.productId === p.id) ||
    (!!it.sku && (it.sku === p.warehouseSku || it.sku === p.sku || it.sku === p.id))
  );
}

function deductSideStockFromCatalog(items: InvoiceStockLine[]) {
  const catalog = loadCatalog();
  let changed = false;
  const next = catalog.map((p) => {
    if (!p.sideKind) return p;
    const hits = items.filter((it) => it.qty > 0 && it.side && matchCatalogProduct(p, it));
    if (!hits.length) return p;
    let sideStock = { a: p.sideStock?.a ?? 0, b: p.sideStock?.b ?? 0 };
    for (const hit of hits) {
      sideStock = applySideStockDelta(sideStock, hit.side, hit.qty);
    }
    changed = true;
    return { ...p, sideStock };
  });
  if (changed) saveCatalog(next);
}

/** استعادة رصيد الجوانب عند تعديل فاتورة */
export function restoreSideStockFromCatalog(items: InvoiceStockLine[]) {
  const catalog = loadCatalog();
  let changed = false;
  const next = catalog.map((p) => {
    if (!p.sideKind) return p;
    const hits = items.filter((it) => it.qty > 0 && it.side && matchCatalogProduct(p, it));
    if (!hits.length) return p;
    let a = p.sideStock?.a ?? 0;
    let b = p.sideStock?.b ?? 0;
    for (const hit of hits) {
      if (hit.side === "a") a += hit.qty;
      else if (hit.side === "b") b += hit.qty;
      else {
        a += hit.qty;
        b += hit.qty;
      }
    }
    changed = true;
    return { ...p, sideStock: { a, b } };
  });
  if (changed) saveCatalog(next);
}

export function assertSalesStockAvailable(
  items: InvoiceStockLine[],
  opts?: { creditInvoiceId?: string; holdSessionId?: string }
) {
  const creditBySku: Record<string, number> = {};
  if (opts?.creditInvoiceId) {
    for (const m of getMovementsByRef(opts.creditInvoiceId, "sales_invoice")) {
      if (!m.sku) continue;
      creditBySku[m.sku] = (creditBySku[m.sku] || 0) + (m.qtyOut || 0);
    }
  }
  for (const it of items) {
    const sku = canonicalStockSku(it.sku, it.productId);
    if (!sku || it.qty <= 0) continue;
    const need = it.side === "pair" ? it.qty * 2 : it.qty;
    const available =
      getSellableQty(sku, { excludeSessionId: opts?.holdSessionId }) +
      (creditBySku[sku] || creditBySku[it.sku || ""] || 0);
    if (available < need) {
      throw new Error(
        `الصنف «${it.name}» غير متاح إلا ${available.toLocaleString("ar-EG")} — المطلوب ${need}`
      );
    }
  }
  assertSideStock(items);
}

function defaultWarehouse() {
  const list = loadWarehouses();
  return list.find((w) => w.isActive) || list[0];
}

export type SalesStockRemaining = {
  sku: string;
  productId?: string;
  remaining: number;
};

export type SalesStockApplyResult = {
  deducted: number;
  remaining: SalesStockRemaining[];
};

function remainingAfterSale(items: InvoiceStockLine[]): SalesStockRemaining[] {
  const seen = new Set<string>();
  const out: SalesStockRemaining[] = [];
  for (const it of items) {
    const sku = canonicalStockSku(it.sku, it.productId);
    if (!sku || seen.has(sku)) continue;
    seen.add(sku);
    out.push({
      sku,
      productId: it.productId,
      remaining: getAvailableQty(sku),
    });
  }
  return out;
}

/** صرف أصناف فاتورة بيع من المخزون (مرة واحدة لكل فاتورة) */
export function applySalesInvoiceStock(params: {
  invoiceId: string;
  items: InvoiceStockLine[];
  note?: string;
  date?: string;
}): SalesStockApplyResult {
  if (getMovementsByRef(params.invoiceId, "sales_invoice").length > 0) {
    return { deducted: 0, remaining: remainingAfterSale(params.items) };
  }
  let count = 0;
  for (const it of params.items) {
    if (it.qty <= 0) continue;
    const sku = canonicalStockSku(it.sku, it.productId);
    if (!sku) {
      throw new Error(`الصنف «${it.name}» غير مربوط بكود مخزون ولا يمكن صرفه`);
    }
    const stockQty = it.side === "pair" ? it.qty * 2 : it.qty;
    const sideNote =
      it.sideKind && it.side
        ? ` · ${sideLabels(it.sideKind)[it.side]}`
        : "";
    dispenseStock({
      sku,
      productId: it.productId,
      productName: it.name,
      qty: stockQty,
      refType: "sales_invoice",
      refId: params.invoiceId,
      date: params.date,
      note: `${params.note || ""}${sideNote}`.trim() || undefined,
      warehouseId: it.warehouseId,
      warehouseName: it.warehouseName,
      bayName: it.bayName,
      shelfName: it.shelfName,
      columnName: it.columnName,
      roomName: it.roomName,
    });
    count += 1;
  }
  deductSideStockFromCatalog(params.items);
  return { deducted: count, remaining: remainingAfterSale(params.items) };
}

/**
 * إرجاع أصناف مرتجع بيع للمخزون — مرآة applySalesInvoiceStock:
 * نفس قاعدة كمية الجوز ونفس استعادة عدّادات الجوانب، وإلا المخزون يرجع ناقص.
 */
export function applySalesReturnStock(params: {
  returnId: string;
  items: InvoiceStockLine[];
  note?: string;
  date?: string;
}): number {
  if (getMovementsByRef(params.returnId, "sales_return").length > 0) return 0;
  let count = 0;
  for (const it of params.items) {
    const sku = canonicalStockSku(it.sku, it.productId);
    if (!sku || it.qty <= 0) continue;
    const stockQty = it.side === "pair" ? it.qty * 2 : it.qty;
    const sideNote = it.sideKind && it.side ? ` · ${sideLabels(it.sideKind)[it.side]}` : "";
    receiveStock({
      sku,
      productName: it.name,
      qty: stockQty,
      refType: "sales_return",
      refId: params.returnId,
      date: params.date,
      note: `${params.note || ""}${sideNote}`.trim() || undefined,
      warehouseId: it.warehouseId,
      warehouseName: it.warehouseName,
      bayName: it.bayName,
      shelfName: it.shelfName,
      columnName: it.columnName,
      roomName: it.roomName,
    });
    count += 1;
  }
  restoreSideStockFromCatalog(params.items);
  return count;
}

/** إلغاء مرتجع: يشيل الكمية اللي رجعت بالغلط بدل ما تفضل متضخّمة في المخزون */
export function reverseSalesReturnStock(returnId: string, items?: InvoiceStockLine[]) {
  const movements = getMovementsByRef(returnId, "sales_return");
  if (!movements.length) return 0;
  reverseStockByRef(returnId, "sales_return");
  purgeStockMovementsByRef(returnId, "sales_return");
  if (items?.length) deductSideStockFromCatalog(items);
  return movements.length;
}

/** علّم أصناف الشراء في الكتالوج إنها محتاجة تسكين (لما الموقع مؤقت) */
function markPurchasedProductsPendingPlacement(items: InvoiceStockLine[]) {
  const catalog = loadCatalog();
  let changed = false;
  const next = catalog.map((p) => {
    const pSku = p.warehouseSku || p.sku || p.id;
    const hit = items.find(
      (it) =>
        it.qty > 0 &&
        ((it.productId && it.productId === p.id) ||
          (it.sku && (it.sku === pSku || it.sku === p.sku || it.sku === p.id)))
    );
    if (!hit) return p;
    const needsPlacement = isUnplacedLocation(hit.bayName, hit.shelfName);
    if (!needsPlacement && hit.bayName && hit.shelfName) {
      return p.pendingPlacement ? { ...p, pendingPlacement: false } : p;
    }
    if (p.pendingPlacement) return p;
    changed = true;
    return { ...p, pendingPlacement: true, showInSales: p.showInSales !== false };
  });
  if (changed) saveCatalog(next);
}

export function purchaseAlreadyInStock(invoiceId?: string): boolean {
  if (!invoiceId?.trim()) return false;
  return getMovementsByRef(invoiceId.trim(), "purchase_invoice").length > 0;
}

export function cogsAmountForLines(items: InvoiceStockLine[]): number {
  const catalog = loadCatalog();
  let sum = 0;
  for (const it of items) {
    if (it.qty <= 0) continue;
    let cost = Number(it.costPrice) || 0;
    if (cost <= 0) {
      const p = catalog.find(
        (x) =>
          (it.productId && x.id === it.productId) ||
          (it.sku && (x.warehouseSku === it.sku || x.sku === it.sku || x.id === it.sku)),
      );
      cost = Number(p?.lastPurchasePrice || p?.defaultPurchasePrice || 0) || 0;
    }
    const stockQty = it.side === "pair" ? it.qty * 2 : it.qty;
    sum += stockQty * cost;
  }
  return Math.round(sum);
}

/** إضافة أصناف فاتورة شراء للمخزون (مرة واحدة لكل فاتورة) + طابور التسكين */
export function applyPurchaseInvoiceStock(params: {
  invoiceId: string;
  items: InvoiceStockLine[];
  note?: string;
  date?: string;
}): number {
  if (getMovementsByRef(params.invoiceId, "purchase_invoice").length > 0) return 0;
  const wh = defaultWarehouse();
  let count = 0;
  const received: InvoiceStockLine[] = [];
  for (const it of params.items) {
    const sku = (it.sku || it.productId || "").trim();
    if (!sku || it.qty <= 0) continue;
    const warehouseName = it.warehouseName || wh?.name || "مخزن المحل الرئيسي";
    const warehouseId = it.warehouseId || wh?.code || wh?.id;
    const bayName = it.bayName || "غير محدد";
    const shelfName = it.shelfName || "غير محدد";
    const saleUnits =
      it.saleUnits?.length
        ? it.saleUnits
        : (() => {
            const cat = loadCatalog().find(
              (p) =>
                (it.productId && p.id === it.productId) ||
                (it.sku && (p.warehouseSku === it.sku || p.sku === it.sku || p.id === it.sku)),
            );
            return cat ? resolveSaleUnits(cat) : undefined;
          })();
    const stockQty = qtyInBasePieces(it.qty, it.unit || "قطعة", saleUnits);
    if (stockQty <= 0) continue;
    receiveStock({
      sku,
      productName: it.name,
      qty: stockQty,
      refType: "purchase_invoice",
      refId: params.invoiceId,
      date: params.date,
      note: params.note || `استلام شراء — بانتظار التسكين`,
      warehouseId,
      warehouseName,
      bayName,
      shelfName,
      columnName: it.columnName,
      roomName: it.roomName || "غير محدد",
      salePrice: it.salePrice,
    });
    received.push({ ...it, sku, warehouseId, warehouseName, bayName, shelfName });
    count += 1;
  }
  markPurchasedProductsPendingPlacement(received);
  return count;
}

/** استلام فعلي على إذن الاستلام — لا يُكرَّر، ويتخطى الفواتير اللي اتخزنت قديماً على رقم الفاتورة */
export function applyGoodsReceiptStock(params: {
  receiptId: string;
  items: InvoiceStockLine[];
  purchaseInvoiceId?: string;
  note?: string;
  date?: string;
}): number {
  if (purchaseAlreadyInStock(params.purchaseInvoiceId)) return 0;
  if (getMovementsByRef(params.receiptId, "goods_receipt").length > 0) return 0;
  const wh = defaultWarehouse();
  let count = 0;
  const received: InvoiceStockLine[] = [];
  for (const it of params.items) {
    const sku = (it.sku || it.productId || "").trim();
    if (!sku || it.qty <= 0) continue;
    const warehouseName = it.warehouseName || wh?.name || "مخزن المحل الرئيسي";
    const warehouseId = it.warehouseId || wh?.code || wh?.id;
    const bayName = it.bayName || "غير محدد";
    const shelfName = it.shelfName || "غير محدد";
    const saleUnits =
      it.saleUnits?.length
        ? it.saleUnits
        : (() => {
            const cat = loadCatalog().find(
              (p) =>
                (it.productId && p.id === it.productId) ||
                (it.sku && (p.warehouseSku === it.sku || p.sku === it.sku || p.id === it.sku)),
            );
            return cat ? resolveSaleUnits(cat) : undefined;
          })();
    const stockQty = qtyInBasePieces(it.qty, it.unit || "قطعة", saleUnits);
    if (stockQty <= 0) continue;
    receiveStock({
      sku,
      productName: it.name,
      qty: stockQty,
      refType: "goods_receipt",
      refId: params.receiptId,
      date: params.date,
      note: params.note || `إذن استلام ${params.receiptId}`,
      warehouseId,
      warehouseName,
      bayName,
      shelfName,
      columnName: it.columnName,
      roomName: it.roomName || "غير محدد",
      salePrice: it.salePrice,
    });
    received.push({ ...it, sku, warehouseId, warehouseName, bayName, shelfName });
    count += 1;
  }
  markPurchasedProductsPendingPlacement(received);
  return count;
}

/** تعديل فاتورة بيع: استعادة الكميات ثم صرف الأصناف الجديدة */
export function replaceSalesInvoiceStock(params: {
  invoiceId: string;
  items: InvoiceStockLine[];
  note?: string;
  date?: string;
  previousItems?: InvoiceStockLine[];
}): SalesStockApplyResult {
  if (params.previousItems?.length) {
    restoreSideStockFromCatalog(params.previousItems);
  }
  reverseStockByRef(params.invoiceId, "sales_invoice");
  purgeStockMovementsByRef(params.invoiceId, "sales_invoice");
  return applySalesInvoiceStock(params);
}

/** تعديل فاتورة شراء: استعادة الكميات ثم استلام الأصناف الجديدة */
export function replacePurchaseInvoiceStock(params: {
  invoiceId: string;
  items: InvoiceStockLine[];
  note?: string;
  date?: string;
}): number {
  reverseStockByRef(params.invoiceId, "purchase_invoice");
  purgeStockMovementsByRef(params.invoiceId, "purchase_invoice");
  return applyPurchaseInvoiceStock(params);
}