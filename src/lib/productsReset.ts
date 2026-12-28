import { addTombstoneIds } from "@/lib/cloudSyncMerge";
import { CATALOG_UPDATED_EVENT } from "@/lib/productCatalogStorage";
import {
  PRODUCTS_OPERATIONAL_WIPED_EVENT,
  PRODUCTS_RESET_FLAG_KEY,
  PRODUCTS_RESET_PUSH_KEY,
  PRODUCT_WIPE_KEYS,
  isProductsResetDone,
} from "@/lib/systemDataBackup";

function idsFromStoredArray(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const ids: string[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== "object") continue;
      const row = item as Record<string, unknown>;
      for (const field of ["id", "sku", "warehouseSku", "productCode", "productId"]) {
        const value = String(row[field] ?? "").trim();
        if (value) ids.push(value);
      }
    }
    return ids;
  } catch {
    return [];
  }
}

function bumpSyncMeta(keys: string[], ts: number) {
  try {
    const raw = localStorage.getItem("erp_cloud_sync_meta_v1");
    const meta = raw ? (JSON.parse(raw) as Record<string, number>) : {};
    for (const key of keys) meta[key] = ts;
    localStorage.setItem("erp_cloud_sync_meta_v1", JSON.stringify(meta));
  } catch {
    /* ignore */
  }
}

/** يفضي الكتالوج والمخزون وكل حركات الأصناف عشان العميل يجرب من صفر */
export function wipeProductOperationalData(): string[] {
  const ts = Date.now();
  for (const key of PRODUCT_WIPE_KEYS) {
    addTombstoneIds(key, idsFromStoredArray(localStorage.getItem(key)), ts);
    localStorage.setItem(key, "[]");
  }
  bumpSyncMeta([...PRODUCT_WIPE_KEYS, "erp_sync_tombstones_v1"], ts);
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(CATALOG_UPDATED_EVENT));
    window.dispatchEvent(new Event(PRODUCTS_OPERATIONAL_WIPED_EVENT));
  }
  return [...PRODUCT_WIPE_KEYS];
}

export function applyMandatoryProductsReset(): boolean {
  if (typeof localStorage === "undefined") return false;
  if (isProductsResetDone()) return false;
  // المسح لمرة واحدة اتنفّذ قبل كده. تشغيله تاني بيمسح منتجات العميل من الجهاز والسحابة.
  localStorage.setItem(PRODUCTS_RESET_FLAG_KEY, "1");
  localStorage.setItem(PRODUCTS_RESET_PUSH_KEY, "done");
  return false;
}
