/**
 * تقرير المخزون: الكمية المتاحة والافتتاحية وتوزيع المخازن والقيمة،
 * بالإضافة ليومية المشتريات والشحنات — مصدر واحد لشاشة جميع المنتجات والتقارير.
 */
import {
  catalogUnitCost,
  getDefaultSaleAmount,
  loadCatalog,
  DEFAULT_CATALOG,
  type CatalogProduct,
} from "@/lib/productCatalogStorage";
import { getAvailableQty, loadStockMovements, type StockMovement } from "@/lib/stockMovementsStorage";
import { getHeldQty } from "@/lib/salesHoldStorage";
import { loadWarehouses } from "@/lib/warehouses";

export type WarehouseSlice = {
  warehouseId: string;
  warehouseName: string;
  qty: number;
};

export type InventoryReportRow = {
  id: string;
  code: string;
  name: string;
  categoryPath: string;
  brand: string;
  originCountry: string;
  unit: string;
  /** الكمية الفعلية في المخزون */
  qty: number;
  /** المحجوز في سلات البيع المفتوحة */
  heldQty: number;
  /** المتاح للبيع = qty − heldQty */
  availableQty: number;
  openingQty: number;
  unitCost: number;
  salePrice: number;
  /** قيمة المخزون بسعر التكلفة */
  costValue: number;
  /** قيمة المخزون بسعر البيع */
  saleValue: number;
  warehouses: WarehouseSlice[];
  showInSales: boolean;
};

export type InventoryReportTotals = {
  products: number;
  qty: number;
  availableQty: number;
  openingQty: number;
  costValue: number;
  saleValue: number;
  outOfStock: number;
  lowStock: number;
};

export type InventoryFilters = {
  search?: string;
  categoryPath?: string;
  brand?: string;
  originCountry?: string;
  warehouseId?: string;
  /** all: الكل · in: متوفر · low: منخفض · out: نافد */
  stockState?: "all" | "in" | "low" | "out";
  /** حد «منخفض» (افتراضي 5) */
  lowThreshold?: number;
};

export const LOW_STOCK_DEFAULT = 5;

function productKeys(p: CatalogProduct): string[] {
  return [p.warehouseSku, p.sku, p.id].map((x) => String(x || "").trim()).filter(Boolean);
}

function physicalQty(p: CatalogProduct): number {
  let qty = 0;
  for (const key of productKeys(p)) qty = Math.max(qty, getAvailableQty(key));
  if (qty > 0) return qty;
  // بعد الصرف الرصيد صفر — متبدلّش الكمية الافتتاحية القديمة مكان المتاح
  const history = productKeys(p).some((key) =>
    loadStockMovements().some((m) => String(m.sku || "").trim().toLowerCase() === String(key).trim().toLowerCase())
  );
  if (history) return 0;
  return Math.max(0, Number(p.openingQty) || 0);
}

function heldFor(p: CatalogProduct): number {
  let held = 0;
  for (const key of productKeys(p)) held = Math.max(held, getHeldQty(key));
  return held;
}

/**
 * مفاتيح stockByWarehouse أسماء مخازن (زي ما بيكتبها syncCatalogQtyAfterMove)،
 * فنحوّلها لـ id عشان الفلترة تشتغل بالاختيار من القائمة.
 */
function warehouseSlices(p: CatalogProduct): WarehouseSlice[] {
  const idByName = new Map(loadWarehouses().map((w) => [w.name, w.id] as const));
  const out: WarehouseSlice[] = [];
  for (const [key, slice] of Object.entries(p.stockByWarehouse || {})) {
    const qty = Math.max(0, Number(slice?.qty) || 0);
    if (qty <= 0) continue;
    out.push({ warehouseId: idByName.get(key) || key, warehouseName: key, qty });
  }
  return out.sort((a, b) => b.qty - a.qty);
}

export function buildInventoryReportRow(p: CatalogProduct): InventoryReportRow {
  const qty = physicalQty(p);
  const heldQty = Math.min(qty, heldFor(p));
  const unitCost = catalogUnitCost(p);
  const salePrice = getDefaultSaleAmount(p);
  return {
    id: p.id,
    code: p.warehouseSku || p.sku || p.id,
    name: p.nameAr || p.nameEn || p.id,
    categoryPath: p.categoryPath || "",
    brand: p.brandPath || p.brand || "",
    originCountry: p.originCountry || "",
    unit: p.unitPiece || "قطعة",
    qty,
    heldQty,
    availableQty: Math.max(0, qty - heldQty),
    openingQty: Math.max(0, Number(p.openingQty) || 0),
    unitCost,
    salePrice,
    costValue: Math.round(qty * unitCost),
    saleValue: Math.round(qty * salePrice),
    warehouses: warehouseSlices(p),
    showInSales: p.showInSales !== false,
  };
}

export function buildInventoryReport(
  filters: InventoryFilters = {},
  catalog?: CatalogProduct[]
): { rows: InventoryReportRow[]; totals: InventoryReportTotals } {
  const low = filters.lowThreshold ?? LOW_STOCK_DEFAULT;
  const needle = (filters.search || "").trim().toLowerCase();
  const all = (catalog || loadCatalog(DEFAULT_CATALOG)).map(buildInventoryReportRow);

  const rows = all.filter((r) => {
    if (needle) {
      const haystack = `${r.name} ${r.code} ${r.brand} ${r.categoryPath} ${r.originCountry}`.toLowerCase();
      if (!haystack.includes(needle)) return false;
    }
    if (filters.categoryPath && !r.categoryPath.startsWith(filters.categoryPath)) return false;
    if (filters.brand && r.brand !== filters.brand) return false;
    if (filters.originCountry && r.originCountry !== filters.originCountry) return false;
    if (
      filters.warehouseId &&
      !r.warehouses.some(
        (w) => w.warehouseId === filters.warehouseId || w.warehouseName === filters.warehouseId
      )
    ) {
      return false;
    }
    const state = filters.stockState || "all";
    if (state === "out" && r.availableQty > 0) return false;
    if (state === "in" && r.availableQty <= 0) return false;
    if (state === "low" && !(r.availableQty > 0 && r.availableQty <= low)) return false;
    return true;
  });

  const totals = rows.reduce<InventoryReportTotals>(
    (acc, r) => ({
      products: acc.products + 1,
      qty: acc.qty + r.qty,
      availableQty: acc.availableQty + r.availableQty,
      openingQty: acc.openingQty + r.openingQty,
      costValue: acc.costValue + r.costValue,
      saleValue: acc.saleValue + r.saleValue,
      outOfStock: acc.outOfStock + (r.availableQty <= 0 ? 1 : 0),
      lowStock: acc.lowStock + (r.availableQty > 0 && r.availableQty <= low ? 1 : 0),
    }),
    {
      products: 0,
      qty: 0,
      availableQty: 0,
      openingQty: 0,
      costValue: 0,
      saleValue: 0,
      outOfStock: 0,
      lowStock: 0,
    }
  );

  return { rows, totals };
}

/** إجمالي الكميات لكل مخزن — لبطاقات «مخزون كل مخزن» */
export function inventoryByWarehouse(rows?: InventoryReportRow[]): WarehouseSlice[] {
  const source = rows || buildInventoryReport().rows;
  const map = new Map<string, WarehouseSlice>();
  for (const r of source) {
    for (const w of r.warehouses) {
      const hit = map.get(w.warehouseId);
      if (hit) hit.qty += w.qty;
      else map.set(w.warehouseId, { ...w });
    }
  }
  return [...map.values()].sort((a, b) => b.qty - a.qty);
}

export type DailyMovementRow = {
  date: string;
  /** عدد الحركات */
  moves: number;
  qtyIn: number;
  qtyOut: number;
  /** مراجع مميزة (فواتير/شحنات) */
  refs: string[];
};

function groupByDate(movements: StockMovement[]): DailyMovementRow[] {
  const map = new Map<string, DailyMovementRow>();
  for (const m of movements) {
    const date = String(m.date || "").slice(0, 10);
    if (!date) continue;
    const hit = map.get(date) || { date, moves: 0, qtyIn: 0, qtyOut: 0, refs: [] };
    hit.moves += 1;
    hit.qtyIn += Number(m.qtyIn) || 0;
    hit.qtyOut += Number(m.qtyOut) || 0;
    if (m.refId && !hit.refs.includes(m.refId)) hit.refs.push(m.refId);
    map.set(date, hit);
  }
  return [...map.values()].sort((a, b) => (a.date < b.date ? 1 : -1));
}

function inRange(date: string, from?: string, to?: string): boolean {
  const d = String(date || "").slice(0, 10);
  if (from && d < from) return false;
  if (to && d > to) return false;
  return true;
}

/** يومية المشتريات: الوارد من فواتير الشراء */
export function dailyPurchases(range: { from?: string; to?: string } = {}): DailyMovementRow[] {
  return groupByDate(
    loadStockMovements().filter(
      (m) => m.refType === "purchase_invoice" && inRange(m.date, range.from, range.to)
    )
  );
}

/** يومية الشحنات: الوارد الافتتاحي والتحويلات (وصول شحنات للمخازن) */
export function dailyShipments(range: { from?: string; to?: string } = {}): DailyMovementRow[] {
  return groupByDate(
    loadStockMovements().filter(
      (m) =>
        (m.refType === "transfer" || m.refType === "opening") &&
        inRange(m.date, range.from, range.to)
    )
  );
}
