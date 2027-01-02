import { markSystemDataActive } from "@/lib/systemDataBackup";
import { getItemQty } from "@/lib/stockMovementsStorage";
import { readBusinessRaw, writeBusinessRaw } from "@/lib/erpStore";

const KEY = "erp_sales_stock_holds_v1";
export const DISCOUNT_HOLD_PREFIX = "POSDISC-";

export type StockHold = {
  id: string;
  sessionId: string;
  lineId: string;
  sku: string;
  productName: string;
  qty: number;
  createdAt: string;
};

export function isDiscountHoldSession(sessionId: string): boolean {
  return String(sessionId || "").startsWith(DISCOUNT_HOLD_PREFIX);
}

export function cloudHoldsPayload(rows: StockHold[]): StockHold[] {
  return rows.filter((row) => isDiscountHoldSession(row.sessionId));
}

export function mergeStockHoldsPreferLocalCart(localRaw: string | null, remoteRaw: string | null): string {
  const parse = (raw: string | null): StockHold[] => {
    try {
      const rows = raw ? (JSON.parse(raw) as StockHold[]) : [];
      return Array.isArray(rows) ? rows : [];
    } catch {
      return [];
    }
  };
  const local = parse(localRaw);
  const remote = parse(remoteRaw);
  const discount = new Map<string, StockHold>();
  for (const row of remote.filter((h) => isDiscountHoldSession(h.sessionId))) discount.set(row.id, row);
  for (const row of local.filter((h) => isDiscountHoldSession(h.sessionId))) {
    if (!discount.has(row.id)) discount.set(row.id, row);
  }
  const localCart = local.filter((h) => !isDiscountHoldSession(h.sessionId));
  return JSON.stringify([...discount.values(), ...localCart]);
}

function loadHolds(): StockHold[] {
  try {
    const raw = readBusinessRaw(KEY);
    if (!raw) return [];
    const p = JSON.parse(raw) as StockHold[];
    return Array.isArray(p) ? p : [];
  } catch {
    return [];
  }
}

function saveHolds(rows: StockHold[]) {
  if (rows.length > 0) markSystemDataActive();
  void writeBusinessRaw(KEY, JSON.stringify(rows));
}

export function newHoldSessionId(): string {
  return `HOLD-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

/** كمية محجوزة لصنف (يمكن استثناء جلسة الفاتورة الحالية) */
export function getHeldQty(sku: string, excludeSessionId?: string): number {
  if (!sku) return 0;
  const key = sku.trim().toLowerCase();
  return loadHolds()
    .filter((h) => {
      if (h.sku.trim().toLowerCase() !== key) return false;
      if (excludeSessionId && h.sessionId === excludeSessionId) return false;
      return true;
    })
    .reduce((s, h) => s + (Number(h.qty) || 0), 0);
}

/** الكمية المتاحة للبيع بعد خصم الحجوزات */
export function getSellableQty(sku: string, opts?: { excludeSessionId?: string }): number {
  return Math.max(0, getItemQty(sku) - getHeldQty(sku, opts?.excludeSessionId));
}

export function upsertLineHold(params: {
  sessionId: string;
  lineId: string;
  sku: string;
  productName: string;
  qty: number;
}): StockHold | null {
  const sku = (params.sku || "").trim();
  const qty = Math.max(0, Number(params.qty) || 0);
  if (!sku || !params.sessionId || !params.lineId) return null;

  const rows = loadHolds();
  const idx = rows.findIndex(
    (h) => h.sessionId === params.sessionId && h.lineId === params.lineId
  );

  // المتاح = رصيد − حجوزات الآخرين − حجوزات أسطر أخرى في نفس الجلسة
  const othersHeld = rows
    .filter((h) => {
      if (h.sku.trim().toLowerCase() !== sku.toLowerCase()) return false;
      if (h.sessionId === params.sessionId && h.lineId === params.lineId) return false;
      return true;
    })
    .reduce((s, h) => s + (Number(h.qty) || 0), 0);
  const physical = getItemQty(sku);
  const available = Math.max(0, physical - othersHeld);
  if (qty > available + 0.001) {
    throw new Error(
      `الكمية غير متاحة للمنتج «${params.productName}» — المتاح ${available.toLocaleString("ar-EG")} (بعد الحجوزات)`
    );
  }

  const row: StockHold = {
    id: idx >= 0 ? rows[idx].id : `H-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    sessionId: params.sessionId,
    lineId: params.lineId,
    sku,
    productName: params.productName,
    qty,
    createdAt: new Date().toISOString(),
  };
  if (idx >= 0) rows[idx] = row;
  else rows.push(row);
  saveHolds(rows);
  return row;
}

export function releaseLineHold(sessionId: string, lineId: string) {
  saveHolds(loadHolds().filter((h) => !(h.sessionId === sessionId && h.lineId === lineId)));
}

export function releaseSessionHolds(sessionId: string) {
  if (!sessionId) return;
  saveHolds(loadHolds().filter((h) => h.sessionId !== sessionId));
}

/** نقل حجز السلة إلى رقم طلب خصم حتى لا يتحرّر عند تفريغ السلة */
export function rekeySessionHolds(fromSessionId: string, toSessionId: string) {
  if (!fromSessionId || !toSessionId || fromSessionId === toSessionId) return;
  saveHolds(
    loadHolds().map((h) => (h.sessionId === fromSessionId ? { ...h, sessionId: toSessionId } : h)),
  );
}

export function getSessionHolds(sessionId: string): StockHold[] {
  return loadHolds().filter((h) => h.sessionId === sessionId);
}
