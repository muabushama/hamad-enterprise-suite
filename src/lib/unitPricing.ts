import type { ProductSaleUnit } from "@/lib/productCatalogStorage";
import { findUnitByName, piecesForUnitName, loadUnits, saveUnits, DEFAULT_UNITS } from "@/lib/productMetaStorage";

/**
 * أسعار بطاقة المنتج (جملة / نصف جملة / افتراضي / تكلفة) = لكل قطعة أساسية.
 * عند البيع بوحدة أخرى (دستة / نص دستة / أروسة):
 *   السعر = سعر_القطعة × عدد_القطع_في_الوحدة
 *   التكلفة = تكلفة_القطعة × عدد_القطع_في_الوحدة
 */

export function resolvePiecesPerUnit(
  unitName: string,
  saleUnits?: ProductSaleUnit[] | null
): number {
  const n = String(unitName || "").trim();
  if (!n) return 1;

  if (saleUnits?.length) {
    const hit = saleUnits.find((u) => u.unitName.trim() === n);
    if (hit && hit.piecesPerUnit > 0) return hit.piecesPerUnit;
  }

  // مرادفات شائعة
  if (/^(نص|نصف)\s*دستة$/i.test(n)) return 6;
  if (/^عروسة$/i.test(n)) return 6; // توافق قديم
  if (/^أروسة$/i.test(n)) return 6;

  const fromMeta = piecesForUnitName(n);
  if (fromMeta > 0) return fromMeta;

  const fuzzy = findUnitByName(n);
  return fuzzy?.piecesPerUnit && fuzzy.piecesPerUnit > 0 ? fuzzy.piecesPerUnit : 1;
}

export function priceForUnit(
  pricePerPiece: number,
  unitName: string,
  saleUnits?: ProductSaleUnit[] | null
): number {
  const base = Number(pricePerPiece) || 0;
  if (base <= 0) return 0;
  return Math.round(base * resolvePiecesPerUnit(unitName, saleUnits) * 100) / 100;
}

export function costForUnit(
  costPerPiece: number,
  unitName: string,
  saleUnits?: ProductSaleUnit[] | null
): number {
  return priceForUnit(costPerPiece, unitName, saleUnits);
}

/** تحويل سعر من وحدة إلى وحدة أخرى مع الحفاظ على قيمة القطعة */
export function convertPriceBetweenUnits(
  price: number,
  fromUnit: string,
  toUnit: string,
  saleUnits?: ProductSaleUnit[] | null
): number {
  const fromP = resolvePiecesPerUnit(fromUnit, saleUnits);
  const toP = resolvePiecesPerUnit(toUnit, saleUnits);
  if (fromP <= 0) return price;
  const perPiece = (Number(price) || 0) / fromP;
  return Math.round(perPiece * toP * 100) / 100;
}

/** ترحيل اختيارات الوحدات القديمة: عروسة → أروسة + نص دستة */
export function ensureStandardSaleUnits() {
  const rows = loadUnits(DEFAULT_UNITS);
  let changed = false;
  const next = rows.map((u) => {
    if (u.name === "عروسة") {
      changed = true;
      return { ...u, name: "أروسة", shortName: "أروسة", piecesPerUnit: u.piecesPerUnit || 6 };
    }
    return u;
  });
  const hasHalf = next.some((u) => /^(نص|نصف)\s*دستة$/.test(u.name));
  if (!hasHalf) {
    next.push({ id: "U-half-dozen", name: "نص دستة", shortName: "نص دستة", piecesPerUnit: 6 });
    changed = true;
  }
  const hasArosa = next.some((u) => u.name === "أروسة");
  if (!hasArosa) {
    next.push({ id: "U-arosa", name: "أروسة", shortName: "أروسة", piecesPerUnit: 6 });
    changed = true;
  }
  // احذف تكرار عروسة بعد الترحيل
  const dedup: typeof next = [];
  const seen = new Set<string>();
  for (const u of next) {
    if (seen.has(u.name)) {
      changed = true;
      continue;
    }
    seen.add(u.name);
    dedup.push(u);
  }
  if (changed) saveUnits(dedup);
  return dedup;
}
