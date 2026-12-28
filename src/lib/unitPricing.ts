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

  // مرادفات شائعة — قبل الميتا عشان لو الوحدات متقفلة/فاضية الحساب يفضل صحيح
  if (/^(نص|نصف)\s*دستة$/i.test(n)) return 6;
  if (/^دستة$/.test(n)) return 12;
  if (/^جوز$/.test(n)) return 2;
  if (/^عروسة$/i.test(n)) return 6; // توافق قديم
  if (/^أروسة$/i.test(n)) return 6;

  const fromMeta = piecesForUnitName(n);
  if (fromMeta > 0) return fromMeta;

  const fuzzy = findUnitByName(n);
  return fuzzy?.piecesPerUnit && fuzzy.piecesPerUnit > 0 ? fuzzy.piecesPerUnit : 1;
}

/** الكمية بالقطعة الأساسية: عدد الوحدات المختارة × سعة الوحدة */
export function qtyInBasePieces(
  qty: number,
  unitName: string,
  saleUnits?: ProductSaleUnit[] | null,
): number {
  const q = Number(qty) || 0;
  const pieces = Math.max(1, resolvePiecesPerUnit(unitName, saleUnits));
  return Math.round(q * pieces * 1000) / 1000;
}

function formatUnitCount(n: number): string {
  const rounded = Math.round(n * 1000) / 1000;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}

/** 12 دستة = 1 كرتونة، حسب سعة الوحدات المسجّلة على المنتج */
export function equivalentUnitLabels(
  qty: number,
  unitName: string,
  saleUnits?: ProductSaleUnit[] | null,
): string[] {
  const q = Number(qty) || 0;
  const current = String(unitName || "").trim();
  if (!q || !current || !saleUnits?.length) return [];
  const pieces = qtyInBasePieces(q, current, saleUnits);
  return [...saleUnits]
    .filter((u) => u.unitName.trim() && u.unitName.trim() !== current && u.piecesPerUnit > 0)
    .sort((a, b) => b.piecesPerUnit - a.piecesPerUnit)
    .map((u) => `${formatUnitCount(pieces / u.piecesPerUnit)} ${u.unitName}`);
}

function cartonUnit(saleUnits: ProductSaleUnit[]) {
  return saleUnits.find((u) => /كرتون/.test(u.unitName));
}

/** (الطول × العرض × الارتفاع ÷ 1,000,000) × عدد الكراتين — الأبعاد بالسم والناتج بالمتر المكعب */
export function unitShipmentVolume(
  qty: number,
  unitName: string,
  saleUnits?: ProductSaleUnit[] | null,
): { cbm: number; cartons: number; length?: number; width?: number; height?: number } | null {
  const q = Number(qty) || 0;
  const current = String(unitName || "").trim();
  if (!q || !current || !saleUnits?.length) return null;
  const selected = saleUnits.find((u) => u.unitName.trim() === current);
  const carton = cartonUnit(saleUnits);
  const cartons = carton
    ? /كرتون/.test(current)
      ? q
      : qtyInBasePieces(q, current, saleUnits) / carton.piecesPerUnit
    : 0;
  if (!cartons) return null;
  const cubicCm =
    selected?.length && selected.width && selected.height
      ? selected.length * selected.width * selected.height
      : selected?.volume;
  if (!cubicCm) return null;
  const cbm = Math.round(((cubicCm / 1_000_000) * cartons) * 1_000_000) / 1_000_000;
  return {
    cbm,
    cartons: Math.round(cartons * 1000) / 1000,
    length: selected?.length,
    width: selected?.width,
    height: selected?.height,
  };
}

/**
 * إجمالي السطر لما سعر الشراء متسجل للقطعة:
 * عدد الدست × 12 × سعر القطعة (مش معاملة الدستة كقطعة واحدة)
 */
export function lineAmountFromPiecePrice(
  qty: number,
  pricePerPiece: number,
  unitName: string,
  saleUnits?: ProductSaleUnit[] | null,
  discount = 0,
): number {
  const gross = qtyInBasePieces(qty, unitName, saleUnits) * (Number(pricePerPiece) || 0);
  return Math.max(0, gross - (Number(discount) || 0));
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
