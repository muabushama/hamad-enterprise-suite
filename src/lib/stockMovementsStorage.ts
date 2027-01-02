import { markSystemDataActive } from "@/lib/systemDataBackup";
import { loadInventory, saveInventory } from "@/lib/inventoryStorage";
import { loadCatalog } from "@/lib/productCatalogStorage";
import { recomputeWarehouseOccupancy } from "@/lib/warehouseOccupancy";
import { isUnplacedLocation } from "@/lib/placementLocation";
import { writeLocalWithoutCloudPush } from "@/lib/cloudSync";
import { readBusinessRaw, writeBusinessRaw } from "@/lib/erpStore";

const KEY = "erp_stock_movements_v1";

export { isUnplacedLocation } from "@/lib/placementLocation";

/** صفوف المخزون اللي لسه في موقع «غير محدد» لنفس الصنف (كل أكواده) */
export function loadUnplacedInventoryRows(sku: string) {
  if (!sku) return [];
  const keys = stockSkuKeys(sku);
  return loadInventory().filter((r) => {
    const code = r.productCode || r.id;
    if (!skuHits(code, keys) && !skuHits(r.id, keys)) return false;
    return (Number(r.qty) || 0) > 0 && isUnplacedLocation(r.bayName, r.shelfName);
  });
}

/** كمية الصنف اللي لسه في موقع «غير محدد» (من فواتير الشراء) */
export function getUnplacedQty(sku: string): number {
  return loadUnplacedInventoryRows(sku).reduce((s, r) => s + (Number(r.qty) || 0), 0);
}

/** بعد كل حركة: حدّث كميات الصنف في كتالوج المنتجات ليظهر في المبيعات */
function syncCatalogQtyAfterMove(sku: string) {
  if (!sku) return;
  try {
    const byWh: Record<string, { qty: number; salePrice?: number; bayName?: string }> = {};
    let hasUnplaced = false;
    let hasPlaced = false;
    for (const r of loadInventory()) {
      const code = r.productCode || r.id;
      if (!skuHits(code, stockSkuKeys(sku)) && !skuHits(r.id, stockSkuKeys(sku))) continue;
      const qty = Number(r.qty) || 0;
      if (qty <= 0) continue;
      const wh = r.warehouseName || "غير محدد";
      const prev = byWh[wh]?.qty || 0;
      byWh[wh] = {
        qty: prev + qty,
        salePrice: r.salePrice ?? byWh[wh]?.salePrice,
        bayName: r.bayName || byWh[wh]?.bayName,
      };
      if (isUnplacedLocation(r.bayName, r.shelfName)) hasUnplaced = true;
      else hasPlaced = true;
    }
    const rows = loadCatalog();
    let changed = false;
    const next = rows.map((p) => {
      const pSku = p.warehouseSku || p.sku || p.id;
      if (pSku !== sku && p.sku !== sku && p.id !== sku && !skuHits(pSku, stockSkuKeys(sku))) return p;
      changed = true;
      // كمية في «غير محدد» = لسه محتاجة تسكين (حتى لو فيه كمية مسكّنة في رف تاني)
      const pendingPlacement = hasUnplaced ? true : hasPlaced ? false : p.pendingPlacement;
      return {
        ...p,
        stockByWarehouse: byWh,
        pendingPlacement,
        openingQty: getItemQty(sku),
      };
    });
    if (changed) {
      const json = JSON.stringify(next);
      try {
        writeLocalWithoutCloudPush("erp_product_catalog_v1", json);
      } catch {
        try {
          void writeBusinessRaw("erp_product_catalog_v1", json);
        } catch {
          /* quota */
        }
      }
      try {
        window.dispatchEvent(new CustomEvent("erp-catalog-updated"));
      } catch {
        /* ignore */
      }
    }
  } catch {
    /* تجاهل أخطاء المزامنة حتى لا تُفشل الحركة */
  }
}

export type StockMovement = {
  id: string;
  sku: string;
  productName: string;
  date: string;
  refType:
    | "purchase_invoice"
    | "purchase_return"
    | "goods_receipt"
    | "sales_invoice"
    | "sales_return"
    | "adjustment"
    | "opening"
    | "transfer";
  refId: string;
  qtyIn: number;
  qtyOut: number;
  warehouseId?: string;
  warehouseName?: string;
  roomName?: string;
  bayName?: string;
  columnName?: string;
  shelfName?: string;
  salePrice?: number;
  note?: string;
  updatedAtMs?: number;
};

export const STOCK_MOVEMENT_SEED: StockMovement[] = [
  {
    id: "SM-0001",
    sku: "MK126-PR001",
    productName: "محرك كهربائي 5HP",
    date: "2026-03-01",
    refType: "opening",
    refId: "OPEN",
    qtyIn: 150,
    qtyOut: 0,
    note: "رصيد أول المدة",
  },
];

let movementsMemo: { raw: string; rows: StockMovement[] } | null = null;

export function loadStockMovements(): StockMovement[] {
  try {
    const raw = readBusinessRaw(KEY);
    if (!raw) {
      movementsMemo = null;
      return [];
    }
    if (movementsMemo && movementsMemo.raw === raw) return movementsMemo.rows;
    const parsed = JSON.parse(raw) as StockMovement[];
    const rows = Array.isArray(parsed) ? parsed : [];
    movementsMemo = { raw, rows };
    return rows;
  } catch {
    movementsMemo = null;
    return [];
  }
}

export const STOCK_UPDATED_EVENT = "erp-stock-updated";

function notifyStockUpdated() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(STOCK_UPDATED_EVENT));
}

export function saveStockMovements(rows: StockMovement[]) {
  if (rows.length > 0) markSystemDataActive();
  movementsMemo = null;
  notifyStockUpdated();
  return writeBusinessRaw(KEY, JSON.stringify(rows));
}

function nextId(rows: StockMovement[]): string {
  const used = new Set(rows.map((r) => r.id));
  let id = "";
  do {
    id = `SM-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  } while (used.has(id));
  return id;
}

export function addStockMovement(m: Omit<StockMovement, "id">): StockMovement {
  const rows = loadStockMovements();
  const row: StockMovement = { ...m, id: nextId(rows), updatedAtMs: Date.now() };
  saveStockMovements([row, ...rows]);
  if (!loadStockMovements().some((saved) => saved.id === row.id && saved.refId === row.refId)) {
    const retry: StockMovement = {
      ...row,
      id: `SM-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
      updatedAtMs: Date.now(),
    };
    saveStockMovements([retry, ...loadStockMovements()]);
    return retry;
  }
  return row;
}

function skuMatch(a: string, b: string): boolean {
  return String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();
}

/** كل أكواد نفس الصنف في الكتالوج — البيع ممكن يستخدم sku والمخزون warehouseSku */
export function stockSkuKeys(sku: string): string[] {
  const key = String(sku || "").trim();
  if (!key) return [];
  const keys = new Set<string>([key]);
  try {
    for (const p of loadCatalog()) {
      const ids = [p.warehouseSku, p.sku, p.id]
        .map((x) => String(x || "").trim())
        .filter(Boolean);
      if (ids.some((id) => skuMatch(id, key))) ids.forEach((id) => keys.add(id));
    }
  } catch {
    /* الكتالوج مش شرط يكون جاهز وقت الاختبار */
  }
  return [...keys];
}

export function canonicalStockSku(sku?: string, productId?: string): string {
  const raw = String(sku || productId || "").trim();
  if (!raw) return "";
  try {
    const p = loadCatalog().find(
      (x) =>
        (productId && x.id === productId) ||
        skuMatch(x.warehouseSku || "", raw) ||
        skuMatch(x.sku || "", raw) ||
        skuMatch(x.id, raw)
    );
    if (p) return String(p.warehouseSku || p.sku || p.id).trim();
  } catch {
    /* ignore */
  }
  return raw;
}

function skuHits(candidate: string, keys: string[]): boolean {
  return keys.some((k) => skuMatch(candidate, k));
}

/** حركات صنف مرتّبة تصاعدياً بالتاريخ مع رصيد كمية تراكمي */
export function getItemCard(
  sku: string,
  warehouseId?: string
): { rows: (StockMovement & { balance: number })[]; balance: number } {
  const key = String(sku || "").trim();
  if (!key) return { rows: [], balance: 0 };
  const keys = stockSkuKeys(key);
  const movements = loadStockMovements()
    .filter(
      (m) =>
        skuHits(m.sku, keys) &&
        (!warehouseId || String(m.warehouseId || "") === String(warehouseId))
    )
    .sort((a, b) => (a.date === b.date ? a.id.localeCompare(b.id) : a.date < b.date ? -1 : 1));
  let balance = 0;
  const rows = movements.map((m) => {
    balance += (m.qtyIn || 0) - (m.qtyOut || 0);
    return { ...m, balance };
  });
  // إن لم توجد حركات، اعرض رصيد المخزون الحالي كسطر افتتاحي
  if (!rows.length) {
    const invBal = getInventoryQty(key);
    if (invBal > 0) {
      return {
        rows: [
          {
            id: "INV-SNAP",
            sku: key,
            productName: key,
            date: new Date().toISOString().split("T")[0],
            refType: "opening",
            refId: "INV",
            qtyIn: invBal,
            qtyOut: 0,
            note: "رصيد من سجل المخزون",
            balance: invBal,
          },
        ],
        balance: invBal,
      };
    }
  }
  return { rows, balance };
}

function catalogOpeningQty(sku: string): number {
  const keys = stockSkuKeys(sku);
  try {
    for (const p of loadCatalog()) {
      const ids = [p.warehouseSku, p.sku, p.id].map((x) => String(x || "").trim()).filter(Boolean);
      if (ids.some((id) => skuHits(id, keys))) return Math.max(0, Number(p.openingQty) || 0);
    }
  } catch {
    /* ignore */
  }
  return 0;
}

function getInventoryQty(sku: string): number {
  try {
    const keys = stockSkuKeys(sku);
    const inv = loadInventory([]);
    return inv
      .filter((r) => skuHits(r.productCode || "", keys) || skuHits(r.id, keys))
      .reduce((s, r) => s + (Number(r.qty) || 0), 0);
  } catch {
    return 0;
  }
}

/**
 * أول حركة على صنف كانت بتتكتب بدون افتتاحي، فالرصيد يبقى سالب أو صفر
 * والدالة كانت ترجع لكمية المخزون القديمة كأن البيع ما حصلش.
 */
function ensureOpeningMovement(sku: string, productName: string) {
  const keys = stockSkuKeys(sku);
  const existing = loadStockMovements().filter((m) => skuHits(m.sku, keys));
  if (existing.length) return;
  const opening = getInventoryQty(sku) || catalogOpeningQty(sku);
  if (opening <= 0) return;
  addStockMovement({
    sku,
    productName: productName || sku,
    date: new Date().toISOString().split("T")[0],
    refType: "opening",
    refId: "OPEN-AUTO",
    qtyIn: opening,
    qtyOut: 0,
    note: "رصيد أول المدة قبل أول صرف",
  });
}

export function getItemQty(sku: string, warehouseId?: string): number {
  const key = String(sku || "").trim();
  if (!key) return 0;
  const keys = stockSkuKeys(key);
  const hasMoves = loadStockMovements().some(
    (m) =>
      skuHits(m.sku, keys) &&
      (!warehouseId || String(m.warehouseId || "") === String(warehouseId))
  );
  // لو فيه حركات: الرصيد منها فقط — صفر يعني نفد، مش «ارجع للأوفر القديم»
  if (hasMoves) return Math.max(0, getItemCard(sku, warehouseId).balance);
  return Math.max(0, getInventoryQty(sku) || catalogOpeningQty(sku));
}

/** الكمية المتاحة للبيع (من الحركات أو صفوف المخزون) */
export function getAvailableQty(sku: string): number {
  return Math.max(0, getItemQty(sku));
}

function adjustInventorySnapshot(
  sku: string,
  delta: number,
  location?: Pick<
    StockMovement,
    | "warehouseId"
    | "warehouseName"
    | "roomName"
    | "bayName"
    | "columnName"
    | "shelfName"
    | "salePrice"
    | "date"
    | "refId"
    | "productName"
  > & { category?: string; unit?: string }
) {
  const keys = stockSkuKeys(sku);
  const rows = loadInventory();
  let changed = false;
  let left = delta;
  const next = rows.map((r) => {
    if (left === 0) return r;
    if (!skuHits(r.productCode || "", keys) && !skuHits(r.id, keys)) return r;
    const sameWarehouse = !location?.warehouseName || r.warehouseName === location.warehouseName;
    const sameRoom = !location?.roomName || r.roomName === location.roomName;
    const sameBay = !location?.bayName || r.bayName === location.bayName;
    const sameColumn =
      !location?.columnName ||
      (r.columnName || "عمود 1") === location.columnName;
    const sameShelf = !location?.shelfName || r.shelfName === location.shelfName;
    if (!sameWarehouse || !sameRoom || !sameBay || !sameColumn || !sameShelf) return r;
    // الصرف يخصم من الصفوف اللي فيها كمية بدل ما يعدّي على الكل أو يفشل لو الكود مختلف شوية
    const take = left < 0 ? -Math.min(-left, Math.max(0, r.qty || 0)) : left;
    if (take === 0) return r;
    left -= take;
    changed = true;
    const qty = Math.max(0, (r.qty || 0) + take);
    const status = qty <= 0 ? "out_of_stock" : qty <= (r.minQty || 0) ? "low_stock" : "in_stock";
    return {
      ...r,
      qty,
      status,
      salePrice: location?.salePrice ?? r.salePrice,
      receivedAt: location?.date ?? r.receivedAt,
      lotRef: location?.refId ?? r.lotRef,
    };
  });
  // لو الموقع في الفاتورة مختلف عن صف المخزون، كمّل الخصم من أي صف لنفس الكود
  if (left < 0) {
    for (let i = 0; i < next.length; i++) {
      if (left === 0) break;
      const r = next[i];
      if (!skuHits(r.productCode || "", keys) && !skuHits(r.id, keys)) continue;
      const take = -Math.min(-left, Math.max(0, r.qty || 0));
      if (take === 0) continue;
      left -= take;
      changed = true;
      const qty = Math.max(0, (r.qty || 0) + take);
      const status = qty <= 0 ? "out_of_stock" : qty <= (r.minQty || 0) ? "low_stock" : "in_stock";
      next[i] = { ...r, qty, status };
    }
  }
  if (!changed && delta > 0 && location?.warehouseName) {
    const qty = delta;
    next.push({
      id: `${sku}-${location.warehouseId || "WH"}-${location.bayName || "BIN"}-${location.columnName || "C"}-${location.shelfName || "S"}-${location.refId || Date.now()}`,
      productCode: sku,
      warehouseCode: location.warehouseId,
      name: location.productName || sku,
      category: location.category || "غير مصنف",
      origin: "—",
      warehouseName: location.warehouseName,
      roomName: location.roomName || "غير محدد",
      bayName: location.bayName || "غير محدد",
      columnName: location.columnName || "عمود 1",
      shelfName: location.shelfName || "غير محدد",
      qty,
      unit: location.unit || "قطعة",
      salePrice: location.salePrice,
      receivedAt: location.date,
      lotRef: location.refId,
      minQty: 0,
      status: "in_stock",
    });
    changed = true;
  }
  if (changed) {
    saveInventory(next);
    notifyStockUpdated();
  }
}

/** إضافة كمية للمخزون (اعتماد فاتورة شراء / تسكين) */
export function receiveStock(p: {
  sku: string;
  productName: string;
  qty: number;
  refType: StockMovement["refType"];
  refId: string;
  date?: string;
  note?: string;
  warehouseId?: string;
  warehouseName?: string;
  roomName?: string;
  bayName?: string;
  columnName?: string;
  shelfName?: string;
  salePrice?: number;
  category?: string;
  unit?: string;
}) {
  if (!p.sku || p.qty <= 0) return;
  addStockMovement({
    sku: p.sku,
    productName: p.productName,
    date: p.date || new Date().toISOString().split("T")[0],
    refType: p.refType,
    refId: p.refId,
    qtyIn: p.qty,
    qtyOut: 0,
    warehouseId: p.warehouseId,
    warehouseName: p.warehouseName,
    roomName: p.roomName,
    bayName: p.bayName,
    columnName: p.columnName,
    shelfName: p.shelfName,
    salePrice: p.salePrice,
    note: p.note,
  });
  adjustInventorySnapshot(p.sku, p.qty, { ...p, date: p.date || new Date().toISOString().split("T")[0] });
  recomputeWarehouseOccupancy();
  syncCatalogQtyAfterMove(p.sku);
}

/** صرف كمية من المخزون (اعتماد فاتورة بيع) */
export function dispenseStock(p: {
  sku: string;
  productId?: string;
  productName: string;
  qty: number;
  refType: StockMovement["refType"];
  refId: string;
  date?: string;
  note?: string;
  warehouseId?: string;
  warehouseName?: string;
  roomName?: string;
  bayName?: string;
  columnName?: string;
  shelfName?: string;
}) {
  const sku = canonicalStockSku(p.sku, p.productId);
  if (p.qty > 0 && !sku) {
    throw new Error(`الصنف «${p.productName}» غير مربوط بكود مخزون ولا يمكن صرفه`);
  }
  if (!sku || p.qty <= 0) return;
  // أول صرف من غير حركة افتتاحية كان بيصفر الرصيد ويرجع يعرض كمية المخزون القديمة
  if (p.refType !== "adjustment") ensureOpeningMovement(sku, p.productName);
  const available = getItemQty(sku, p.warehouseId);
  if (available < p.qty && p.refType !== "adjustment") {
    throw new Error(`الكمية المتاحة للصنف «${p.productName}» (${available}) أقل من المطلوب (${p.qty})`);
  }
  addStockMovement({
    sku,
    productName: p.productName,
    date: p.date || new Date().toISOString().split("T")[0],
    refType: p.refType,
    refId: p.refId,
    qtyIn: 0,
    qtyOut: p.qty,
    warehouseId: p.warehouseId,
    warehouseName: p.warehouseName,
    roomName: p.roomName,
    bayName: p.bayName,
    columnName: p.columnName,
    shelfName: p.shelfName,
    note: p.note,
  });
  adjustInventorySnapshot(sku, -p.qty, p);
  recomputeWarehouseOccupancy();
  syncCatalogQtyAfterMove(sku);
}

/** حركات مخزون مرتبطة بمرجع (فاتورة، جرد، إلخ) */
export function getMovementsByRef(refId: string, refType?: StockMovement["refType"]): StockMovement[] {
  return loadStockMovements().filter(
    (m) => m.refId === refId && (!refType || m.refType === refType)
  );
}

/** عكس حركات المخزون لمرجع (عند حذف فاتورة معتمدة مثلاً) */
export function reverseStockByRef(refId: string, refType?: StockMovement["refType"]) {
  const voidRef = `${refId}-VOID`;
  const movements = getMovementsByRef(refId, refType);
  for (const m of movements) {
    const loc = {
      warehouseId: m.warehouseId,
      warehouseName: m.warehouseName,
      roomName: m.roomName,
      bayName: m.bayName,
      columnName: m.columnName,
      shelfName: m.shelfName,
      salePrice: m.salePrice,
      date: m.date,
    };
    if (m.qtyIn > 0) {
      dispenseStock({
        sku: m.sku,
        productName: m.productName,
        qty: m.qtyIn,
        refType: "adjustment",
        refId: voidRef,
        note: `عكس حركة ${refId}`,
        ...loc,
      });
    }
    if (m.qtyOut > 0) {
      receiveStock({
        sku: m.sku,
        productName: m.productName,
        qty: m.qtyOut,
        refType: "adjustment",
        refId: voidRef,
        note: `عكس حركة ${refId}`,
        ...loc,
      });
    }
  }
  return movements.length;
}

/** حذف حركات المرجع وعكسها من السجل بعد استعادة الكميات (لتعديل فاتورة) */
export function purgeStockMovementsByRef(refId: string, refType?: StockMovement["refType"]) {
  const voidRef = `${refId}-VOID`;
  const rows = loadStockMovements().filter((m) => {
    if (m.refId === refId || m.refId === voidRef) {
      if (!refType) return false;
      // حركات العكس تُسجَّل كـ adjustment
      if (m.refId === voidRef) return false;
      return m.refType !== refType;
    }
    return true;
  });
  saveStockMovements(rows);
}
