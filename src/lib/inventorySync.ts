import { loadInventory, saveInventory, type InventoryItem } from "@/lib/inventoryStorage";
import { loadCatalog, DEFAULT_CATALOG, type CatalogProduct, type ProductBranchStock, branchStockRowKey, resolveStockWarehouseIds } from "@/lib/productCatalogStorage";
import { dispenseStock, receiveStock } from "@/lib/stockMovementsStorage";
import { loadActivityBranches } from "@/lib/activityBranchesStorage";
import { loadWarehouses, DEFAULT_COLUMN_NAME } from "@/lib/warehouses";
import { recomputeWarehouseOccupancy } from "@/lib/warehouseOccupancy";

/** موقع افتراضي داخل فرع (أول مخزن/غرفة/باكية/رف أو قيم عامة) */
export function defaultLocationForBranch(
  branchId: string,
  preferredWarehouseId?: string
): {
  warehouseId: string;
  warehouseCode: string;
  warehouseName: string;
  roomName: string;
  bayName: string;
  columnName: string;
  shelfName: string;
} | null {
  const br = loadActivityBranches().find((b) => b.id === branchId);
  const warehouses = loadWarehouses().filter(
    (w) => w.branchId === branchId || br?.warehouseIds.includes(w.id)
  );
  if (!warehouses.length) return null;
  const w =
    (preferredWarehouseId && warehouses.find((x) => x.id === preferredWarehouseId)) ||
    warehouses[0];
  const room = w.rooms[0];
  const bay = room?.bays[0];
  const col = bay?.columns[0];
  const slot = col?.slots[0];
  return {
    warehouseId: w.id,
    warehouseCode: w.code,
    warehouseName: w.name,
    roomName: room?.name || "عام",
    bayName: bay?.name || "عام",
    columnName: col?.name || DEFAULT_COLUMN_NAME,
    shelfName: slot?.name || "1",
  };
}

/**
 * تطبيق كميات الفروع على المخزون (فرق الكمية عن آخر حفظ).
 * يُحدّث أيضاً stockByWarehouse و openingQty على المنتج المُرجع.
 */
export function applyProductBranchStocks(
  product: CatalogProduct,
  previous: ProductBranchStock[] = [],
  opts?: { placeImmediately?: boolean }
): CatalogProduct {
  const sku = resolveProductSku(product);
  const next = (product.branchStocks || []).filter((s) => s.branchId && (s.qty || 0) >= 0);
  const prevMap = new Map(previous.map((s) => [branchStockRowKey(s), s]));
  const nextIds = new Set(next.map((s) => branchStockRowKey(s)));
  const stockByWarehouse = { ...(product.stockByWarehouse || {}) };
  const salePrice = product.priceRetail ?? product.defaultSalePrice;
  const unit = product.unitPiece || product.preferredUnit || "قطعة";
  const category = product.categoryPath || product.subCategory || "غير مصنف";

  const applyDelta = (branchId: string, delta: number, warehouseId?: string) => {
    if (!delta) return;
    const loc = defaultLocationForBranch(branchId, warehouseId);
    if (!loc) {
      throw new Error(`الفرع ${branchId} ليس له مخازن مربوطة — اربط مخزناً من فروع النشاط أولاً`);
    }
    const placeNow = !!opts?.placeImmediately;
    const roomName = placeNow ? loc.roomName : "غير محدد";
    const bayName = placeNow ? loc.bayName : "غير محدد";
    const columnName = placeNow ? loc.columnName : DEFAULT_COLUMN_NAME;
    const shelfName = placeNow ? loc.shelfName : "غير محدد";
    const refId = `BRSTOCK-${product.id}-${branchId}-${Date.now().toString(36)}`;
    if (delta > 0) {
      receiveStock({
        sku,
        productName: product.nameAr,
        qty: delta,
        refType: "opening",
        refId,
        warehouseId: loc.warehouseCode || loc.warehouseId,
        warehouseName: loc.warehouseName,
        roomName,
        bayName,
        columnName,
        shelfName,
        salePrice,
        category,
        unit,
        note: placeNow
          ? "كمية فعلية بدون فاتورة شراء"
          : `توزيع على فرع النشاط من بطاقة المنتج — بانتظار التسكين`,
      });
    } else {
      dispenseStock({
        sku,
        productName: product.nameAr,
        qty: Math.abs(delta),
        refType: "adjustment",
        refId,
        warehouseId: loc.warehouseCode || loc.warehouseId,
        warehouseName: loc.warehouseName,
        roomName,
        bayName,
        columnName,
        shelfName,
        note: `تعديل كمية فرع من بطاقة المنتج`,
      });
    }
    const prevQty = stockByWarehouse[loc.warehouseName]?.qty || 0;
    stockByWarehouse[loc.warehouseName] = {
      qty: Math.max(0, prevQty + delta),
      salePrice: salePrice ?? stockByWarehouse[loc.warehouseName]?.salePrice,
      bayName,
    };
  };

  for (const row of next) {
    const old = prevMap.get(branchStockRowKey(row))?.qty || 0;
    const qty = Math.max(0, Number(row.qty) || 0);
    const warehouseId = resolveStockWarehouseIds(row)[0] || row.warehouseId;
    applyDelta(row.branchId, qty - old, warehouseId);
  }
  for (const [key, old] of prevMap) {
    if (nextIds.has(key)) continue;
    applyDelta(old.branchId, -(old.qty || 0), resolveStockWarehouseIds(old)[0] || old.warehouseId);
  }

  const openingQty = next.reduce((s, r) => s + Math.max(0, Number(r.qty) || 0), 0);
  const branchIds = [...new Set(next.map((r) => r.branchId))];

  recomputeWarehouseOccupancy();

  return {
    ...product,
    branchStocks: next,
    branchIds,
    openingQty,
    stockByWarehouse,
    // أي كمية جديدة على الفرع تبقى بانتظار التسكين
    pendingPlacement: opts?.placeImmediately ? false : openingQty > 0 ? true : product.pendingPlacement,
  };
}

/** يوحّد كود الصنف بين الكتالوج والمخزون */
export function resolveProductSku(p: Pick<CatalogProduct, "id" | "sku" | "warehouseSku" | "nameAr">): string {
  return p.warehouseSku || p.sku || p.id;
}

export function findInventoryBySkuOrName(sku?: string, name?: string): InventoryItem | undefined {
  const rows = loadInventory();
  if (sku) {
    const bySku = rows.find(
      (r) => r.productCode === sku || r.id === sku || (r.productCode || r.id) === sku
    );
    if (bySku) return bySku;
  }
  if (name) {
    return rows.find((r) => r.name.trim() === name.trim());
  }
  return undefined;
}

/** إجمالي الكمية عبر كل مواقع الصنف، اختيارياً داخل مخزن واحد. */
export function sumInventoryQty(sku?: string, name?: string, warehouseName?: string): number {
  const rows = loadInventory();
  return rows
    .filter((r) => {
      const matches = sku
        ? r.productCode === sku || r.id === sku || (r.productCode || r.id) === sku
        : !!name && r.name.trim() === name.trim();
      if (!matches) return false;
      return !warehouseName || r.warehouseName === warehouseName;
    })
    .reduce((sum, r) => sum + (Number(r.qty) || 0), 0);
}

/** بعد تعديل منتج في الكتالوج: حدّث اسم الصنف وسعر البيع في صفوف المخزون المرتبطة */
export function syncCatalogProductToInventory(p: CatalogProduct) {
  const sku = resolveProductSku(p);
  const rows = loadInventory();
  let changed = false;
  const next = rows.map((r) => {
    const match =
      (r.productCode || r.id) === sku ||
      r.id === p.id ||
      r.name === p.nameAr ||
      (p.sku && (r.productCode === p.sku || r.id === p.sku));
    if (!match) return r;
    changed = true;
    const retail = p.priceRetail ?? r.salePrice;
    return {
      ...r,
      name: p.nameAr,
      category: p.categoryPath?.split("←").pop()?.trim() || r.category,
      unit: p.unitPiece || r.unit,
      salePrice: retail,
      productCode: sku,
    };
  });
  if (changed) saveInventory(next);
}

/** نقل كمية بين موقعين في المخزون */
export function transferStockBetweenLocations(p: {
  sku: string;
  productName: string;
  qty: number;
  refId: string;
  date?: string;
  from: { warehouseName: string; bayName?: string; shelfName?: string; warehouseId?: string };
  to: { warehouseName: string; bayName?: string; shelfName?: string; warehouseId?: string };
  note?: string;
}) {
  if (!p.sku || p.qty <= 0) return;
  // إجمالي الكمية في مخزن المصدر — قراءة صف واحد كانت ترفض نقلاً صحيحاً
  // عندما يكون الصنف موزّعاً على أكثر من موقع داخل نفس المخزن.
  const systemQty = sumInventoryQty(p.sku, p.productName, p.from.warehouseName);
  if (systemQty < p.qty) {
    throw new Error(`الكمية المتاحة (${systemQty}) أقل من المطلوب نقله (${p.qty})`);
  }
  const available = findInventoryBySkuOrName(p.sku, p.productName);
  dispenseStock({
    sku: p.sku,
    productName: p.productName,
    qty: p.qty,
    refType: "adjustment",
    refId: p.refId,
    date: p.date,
    warehouseName: p.from.warehouseName,
    bayName: p.from.bayName,
    shelfName: p.from.shelfName,
    warehouseId: p.from.warehouseId,
    note: p.note || "نقل صادر",
  });
  receiveStock({
    sku: p.sku,
    productName: p.productName,
    qty: p.qty,
    refType: "adjustment",
    refId: p.refId,
    date: p.date,
    warehouseName: p.to.warehouseName,
    bayName: p.to.bayName,
    shelfName: p.to.shelfName,
    warehouseId: p.to.warehouseId,
    salePrice: available?.salePrice,
    note: p.note || "نقل وارد",
  });
}

export type StocktakeLine = { sku: string; productName: string; systemQty: number; countedQty: number };

/** تطبيق فروق الجرد على المخزون */
export function applyStocktakeAdjustments(
  stocktakeId: string,
  warehouseName: string,
  lines: StocktakeLine[],
  scope?: { roomName?: string; bayName?: string; shelfName?: string }
) {
  let surplus = 0;
  let deficit = 0;
  let matched = 0;
  for (const line of lines) {
    const diff = line.countedQty - line.systemQty;
    if (diff === 0) {
      matched += 1;
      continue;
    }
    if (diff > 0) {
      surplus += diff;
      receiveStock({
        sku: line.sku,
        productName: line.productName,
        qty: diff,
        refType: "adjustment",
        refId: stocktakeId,
        warehouseName,
        bayName: scope?.bayName,
        shelfName: scope?.shelfName,
        note: `فائض جرد ${stocktakeId}`,
      });
    } else {
      deficit += Math.abs(diff);
      dispenseStock({
        sku: line.sku,
        productName: line.productName,
        qty: Math.abs(diff),
        refType: "adjustment",
        refId: stocktakeId,
        warehouseName,
        bayName: scope?.bayName,
        shelfName: scope?.shelfName,
        note: `عجز جرد ${stocktakeId}`,
      });
    }
  }
  return { matched, surplus, deficit, totalItems: lines.length };
}

/** أصناف المخزون ضمن نطاق الجرد */
export function inventoryInStocktakeScope(
  warehouseName: string,
  scope?: { roomName?: string; bayName?: string; columnName?: string; shelfName?: string }
): InventoryItem[] {
  return loadInventory().filter((r) => {
    if (r.warehouseName !== warehouseName) return false;
    if (scope?.roomName && r.roomName !== scope.roomName) return false;
    if (scope?.bayName && r.bayName !== scope.bayName) return false;
    if (scope?.columnName && r.columnName !== scope.columnName) return false;
    if (scope?.shelfName && r.shelfName !== scope.shelfName) return false;
    return true;
  });
}

/** ربط كتالوج المنتجات بأسماء المخزون للبحث في الفواتير */
export function catalogSkuForName(name: string): string {
  const cat = loadCatalog(DEFAULT_CATALOG).find((p) => p.nameAr === name);
  return cat ? resolveProductSku(cat) : name;
}
