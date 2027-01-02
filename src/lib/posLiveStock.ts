import { canonicalStockSku } from "@/lib/stockMovementsStorage";
import { getSellableQty } from "@/lib/salesHoldStorage";
import type { SalesStockRemaining } from "@/lib/invoiceStockOps";

export type PosLiveQtyMap = Record<string, number>;

export function posStockKey(sku?: string, productId?: string): string {
  return canonicalStockSku(sku, productId) || String(sku || "").trim();
}

/** الكمية المعروضة: الحالة المحلية أولاً حتى لو التخزين رجّع رقم أقدم */
export function readPosLiveQty(
  map: PosLiveQtyMap,
  sku?: string,
  productId?: string,
  excludeSessionId?: string
): number {
  const key = posStockKey(sku, productId);
  if (!key) return 0;
  if (Object.prototype.hasOwnProperty.call(map, key)) return Math.max(0, Number(map[key]) || 0);
  return getSellableQty(key, { excludeSessionId });
}

/** بعد البيع: ثبّت المتبقي من الـ payload — لا ترفع مفتاح موجود برقم أكبر */
export function patchPosLiveQty(map: PosLiveQtyMap, remaining: SalesStockRemaining[]): PosLiveQtyMap {
  const next = { ...map };
  for (const row of remaining) {
    const key = posStockKey(row.sku, row.productId);
    if (!key) continue;
    const incoming = Math.max(0, Number(row.remaining) || 0);
    if (Object.prototype.hasOwnProperty.call(next, key)) {
      next[key] = Math.min(Math.max(0, Number(next[key]) || 0), incoming);
    } else {
      next[key] = incoming;
    }
  }
  return next;
}

/** املأ المفاتيح الناقصة فقط — بعد البيع ما نكتبش فوق الخصم برصيد افتتاحي أعلى */
export function hydratePosLiveQty(
  map: PosLiveQtyMap,
  keys: Array<{ sku?: string; productId?: string }>,
  excludeSessionId?: string
): PosLiveQtyMap {
  let changed = false;
  const next = { ...map };
  for (const row of keys) {
    const key = posStockKey(row.sku, row.productId);
    if (!key || Object.prototype.hasOwnProperty.call(next, key)) continue;
    next[key] = getSellableQty(key, { excludeSessionId });
    changed = true;
  }
  return changed ? next : map;
}

/** بعد حركة مخزون سحابية: أعد قراءة الرصيد الفعلي للمفاتيح الظاهرة فقط */
export function refreshPosLiveQtyFromStorage(
  map: PosLiveQtyMap,
  keys: Array<{ sku?: string; productId?: string }>,
  excludeSessionId?: string
): PosLiveQtyMap {
  let changed = false;
  const next = { ...map };
  const seen = new Set<string>();
  for (const row of keys) {
    const key = posStockKey(row.sku, row.productId);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    const fresh = Math.max(0, getSellableQty(key, { excludeSessionId }));
    if (!Object.prototype.hasOwnProperty.call(next, key) || next[key] !== fresh) {
      next[key] = fresh;
      changed = true;
    }
  }
  return changed ? next : map;
}

export function coalesceCallback(fn: () => void, waitMs = 32): () => void {
  let timer: ReturnType<typeof setTimeout> | 0 = 0;
  return () => {
    if (timer) return;
    timer = setTimeout(() => {
      timer = 0;
      fn();
    }, waitMs);
  };
}
