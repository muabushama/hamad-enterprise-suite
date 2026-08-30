import { isSeedDataDisabled, markSystemDataActive } from "@/lib/systemDataBackup";
import { loadInventory, saveInventory } from "@/lib/inventoryStorage";
import { loadCatalog, saveCatalog } from "@/lib/productCatalogStorage";
import { recomputeWarehouseOccupancy } from "@/lib/warehouseOccupancy";
import { isUnplacedLocation } from "@/lib/placementLocation";

const KEY = "erp_stock_movements_v1";

export { isUnplacedLocation } from "@/lib/placementLocation";

/** كمية الصنف اللي لسه في موقع «غير محدد» (من فواتير الشراء) */
export function getUnplacedQty(sku: string): number {
  if (!sku) return 0;
  return loadInventory()
    .filter((r) => {
      const code = r.productCode || r.id;
      if (code !== sku && r.id !== sku) return false;
      return (Number(r.qty) || 0) > 0 && isUnplacedLocation(r.bayName, r.shelfName);
    })
    .reduce((s, r) => s + (Number(r.qty) || 0), 0);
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
      if (code !== sku && r.id !== sku) continue;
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
      if (pSku !== sku && p.sku !== sku && p.id !== sku) return p;
      changed = true;
      // كمية في «غير محدد» = لسه محتاجة تسكين (حتى لو فيه كمية مسكّنة في رف تاني)
      const pendingPlacement = hasUnplaced ? true : hasPlaced ? false : p.pendingPlacement;
      return {
        ...p,
        stockByWarehouse: byWh,
        pendingPlacement,
      };
    });
    if (changed) saveCatalog(next);
  } catch {
    /* تجاهل أخطاء المزامنة حتى لا تُفشل الحركة */
  }
}

export type StockMovement = {
  id: string;
  sku: string;
  productName: string;
  date: string;
  refType: "purchase_invoice" | "purchase_return" | "sales_invoice" | "sales_return" | "adjustment" | "opening" | "transfer";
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
};

const SEED: StockMovement[] = [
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

export function loadStockMovements(): StockMovement[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) {
      if (isSeedDataDisabled()) return [];
      localStorage.setItem(KEY, JSON.stringify(SEED));
      return SEED;
    }
    const parsed = JSON.parse(raw) as StockMovement[];
    return Array.isArray(parsed) ? parsed : isSeedDataDisabled() ? [] : SEED;
  } catch {
    return isSeedDataDisabled() ? [] : SEED;
  }
}

export function saveStockMovements(rows: StockMovement[]) {
  if (rows.length > 0) markSystemDataActive();
  localStorage.setItem(KEY, JSON.stringify(rows));
}

function nextId(rows: StockMovement[]): string {
  const max = rows.reduce((m, r) => {
    const n = Number(r.id.replace(/[^\d]/g, ""));
    return Number.isFinite(n) ? Math.max(m, n) : m;
  }, 0);
  return `SM-${String(max + 1).padStart(4, "0")}`;
}

export function addStockMovement(m: Omit<StockMovement, "id">): StockMovement {
  const rows = loadStockMovements();
  const row: StockMovement = { ...m, id: nextId(rows) };
  saveStockMovements([row, ...rows]);
  return row;
}

function skuMatch(a: string, b: string): boolean {
  return String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();
}

/** حركات صنف مرتّبة تصاعدياً بالتاريخ مع رصيد كمية تراكمي */
export function getItemCard(
  sku: string,
  warehouseId?: string
): { rows: (StockMovement & { balance: number })[]; balance: number } {
  const key = String(sku || "").trim();
  if (!key) return { rows: [], balance: 0 };
  const movements = loadStockMovements()
    .filter(
      (m) =>
        skuMatch(m.sku, key) &&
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

function getInventoryQty(sku: string): number {
  try {
    const inv = loadInventory([]);
    return inv
      .filter((r) => skuMatch(r.productCode || "", sku) || skuMatch(r.id, sku))
      .reduce((s, r) => s + (Number(r.qty) || 0), 0);
  } catch {
    return 0;
  }
}

export function getItemQty(sku: string, warehouseId?: string): number {
  const fromCard = getItemCard(sku, warehouseId).balance;
  if (fromCard > 0) return fromCard;
  return getInventoryQty(sku);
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
  const rows = loadInventory();
  let changed = false;
  const next = rows.map((r) => {
    const sameSku = (r.productCode || r.id) === sku || r.id === sku;
    const sameWarehouse = !location?.warehouseName || r.warehouseName === location.warehouseName;
    const sameRoom = !location?.roomName || r.roomName === location.roomName;
    const sameBay = !location?.bayName || r.bayName === location.bayName;
    const sameColumn =
      !location?.columnName ||
      (r.columnName || "عمود 1") === location.columnName;
    const sameShelf = !location?.shelfName || r.shelfName === location.shelfName;
    if (sameSku && sameWarehouse && sameRoom && sameBay && sameColumn && sameShelf) {
      changed = true;
      const qty = Math.max(0, (r.qty || 0) + delta);
      const status = qty <= 0 ? "out_of_stock" : qty <= (r.minQty || 0) ? "low_stock" : "in_stock";
      return {
        ...r,
        qty,
        status,
        salePrice: location?.salePrice ?? r.salePrice,
        receivedAt: location?.date ?? r.receivedAt,
        lotRef: location?.refId ?? r.lotRef,
      };
    }
    return r;
  });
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
  if (changed) saveInventory(next);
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
  if (!p.sku || p.qty <= 0) return;
  const available = getItemQty(p.sku, p.warehouseId);
  if (available < p.qty && p.refType !== "adjustment") {
    throw new Error(`الكمية المتاحة للصنف «${p.productName}» (${available}) أقل من المطلوب (${p.qty})`);
  }
  addStockMovement({
    sku: p.sku,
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
  adjustInventorySnapshot(p.sku, -p.qty, p);
  recomputeWarehouseOccupancy();
  syncCatalogQtyAfterMove(p.sku);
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
