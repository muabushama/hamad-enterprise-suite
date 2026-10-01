import { containerCbm, type ContainerType } from "@/lib/container/containerTypesStorage";
import type { ShipmentLine } from "@/lib/container/engineTypes";
import { loadCatalog, resolveProductBox, type CatalogProduct } from "@/lib/productCatalogStorage";
import { fmtDimsCm } from "@/lib/container/units";

/** يحوّل منتج + كمية إلى سطر شحنة جاهز للمحرك */
export function lineFromProduct(product: CatalogProduct, qty: number): ShipmentLine {
  const box = resolveProductBox(product);
  return {
    productId: box.productId,
    sku: box.sku,
    name: box.name,
    qty: Math.max(0, Math.round(qty)),
    lengthMm: box.lengthMm,
    widthMm: box.widthMm,
    heightMm: box.heightMm,
    weightKg: box.weightKg,
    stackable: box.stackable,
    fragile: box.fragile,
    keepUpright: box.keepUpright,
    rotationAllowed: box.rotationAllowed,
    allowedOrientations: box.allowedOrientations,
    maxStackHeightMm: box.maxStackHeightMm,
    maxWeightAboveKg: box.maxWeightAboveKg,
    color: box.color,
    imageUrl: box.imageUrl,
    categoryPath: box.categoryPath,
    supplierId: box.supplierId,
    measurementSource: box.measurementSource,
    measurementConfidence: box.measurementConfidence,
    estimated: box.estimated,
  };
}

/** أسطر شحنة من قائمة { productId, qty } باستخدام كتالوج النظام */
export function linesFromSelection(
  selection: Array<{ productId: string; qty: number }>,
  catalog?: CatalogProduct[]
): ShipmentLine[] {
  const rows = catalog ?? loadCatalog();
  const byId = new Map(rows.map((p) => [p.id, p]));
  const out: ShipmentLine[] = [];
  for (const sel of selection) {
    const product = byId.get(sel.productId);
    if (!product || sel.qty <= 0) continue;
    out.push(lineFromProduct(product, sel.qty));
  }
  return out;
}

export type ShipmentStats = {
  productCount: number;
  pieces: number;
  totalWeightKg: number;
  totalCbm: number;
  /** CBM للوحدة الواحدة لكل صنف */
  unitCbmBySku: Record<string, number>;
  largest?: { sku: string; name: string; cbm: number; dims: string };
  heaviest?: { sku: string; name: string; weightKg: number };
  estimatedCount: number;
  expectedContainers: number;
  expectedContainerType?: ContainerType;
};

export function unitCbm(line: ShipmentLine): number {
  return (line.lengthMm / 1000) * (line.widthMm / 1000) * (line.heightMm / 1000);
}

/** حسابات لوحة الشحنة */
export function computeShipmentStats(
  lines: ShipmentLine[],
  containerTypes: ContainerType[]
): ShipmentStats {
  let pieces = 0;
  let totalWeightKg = 0;
  let totalCbm = 0;
  let estimatedCount = 0;
  const unitCbmBySku: Record<string, number> = {};

  let largest: ShipmentStats["largest"];
  let heaviest: ShipmentStats["heaviest"];

  for (const l of lines) {
    const u = unitCbm(l);
    unitCbmBySku[l.sku] = u;
    pieces += l.qty;
    totalWeightKg += l.qty * l.weightKg;
    totalCbm += l.qty * u;
    if (l.estimated) estimatedCount += 1;

    if (!largest || u > largest.cbm) {
      largest = {
        sku: l.sku,
        name: l.name,
        cbm: u,
        dims: fmtDimsCm(l.lengthMm, l.widthMm, l.heightMm),
      };
    }
    if (!heaviest || l.weightKg > heaviest.weightKg) {
      heaviest = { sku: l.sku, name: l.name, weightKg: l.weightKg };
    }
  }

  // أفضل نوع حاوية من حيث السعة لتقدير العدد المتوقع
  const active = containerTypes.filter((t) => t.isActive !== false);
  const best = active.length
    ? [...active].sort((a, b) => containerCbm(b) - containerCbm(a))[0]
    : undefined;

  let expectedContainers = 0;
  if (best) {
    // معامل حشو عملي 85% — التقدير السريع قبل تشغيل المحرك
    const practicalCbm = containerCbm(best) * 0.85;
    const byVolume = practicalCbm > 0 ? Math.ceil(totalCbm / practicalCbm) : 0;
    const byWeight = best.maxPayloadKg > 0 ? Math.ceil(totalWeightKg / best.maxPayloadKg) : 0;
    expectedContainers = Math.max(1, byVolume, byWeight);
  }

  return {
    productCount: lines.length,
    pieces,
    totalWeightKg,
    totalCbm,
    unitCbmBySku,
    largest,
    heaviest,
    estimatedCount,
    expectedContainers,
    expectedContainerType: best,
  };
}

/** سعة متبقية في حاوية */
export function remainingCapacity(params: {
  container: ContainerType;
  currentWeightKg: number;
  currentCargoCbm: number;
}): { weightKg: number; cbm: number; weightPct: number; cbmPct: number } {
  const capacity = containerCbm(params.container);
  const weightKg = Math.max(0, params.container.maxPayloadKg - params.currentWeightKg);
  const cbm = Math.max(0, capacity - params.currentCargoCbm);
  return {
    weightKg,
    cbm,
    weightPct: params.container.maxPayloadKg > 0 ? (weightKg / params.container.maxPayloadKg) * 100 : 0,
    cbmPct: capacity > 0 ? (cbm / capacity) * 100 : 0,
  };
}
