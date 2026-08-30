import type { Bin, WarehouseLayout } from "@/lib/slotting/layoutStorage";
import { findBin } from "@/lib/slotting/layoutStorage";
import { bestFit } from "@/lib/slotting/fit";
import { boxesOverlap, volumeMm3 } from "@/lib/slotting/geometry";
import type { ScoreItem } from "@/lib/slotting/scoring";

export type ValidationResult = {
  ok: boolean;
  errors: string[];
  warnings: string[];
};

export function validatePlacement(
  layout: WarehouseLayout,
  item: ScoreItem,
  bin: Bin,
  usedKg: number,
  usedMm3: number
): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const fit = bestFit(item, bin, usedMm3);
  if (!fit) errors.push(`الصنف لا يدخل الباكية ${bin.code} بالأبعاد الثلاثة`);
  if (usedKg + item.weightKg > bin.maxWeightKg + 1e-6) {
    errors.push(`تجاوز الوزن المسموح في ${bin.code} (${bin.maxWeightKg} كجم)`);
  }
  const found = findBin(layout, bin.id);
  if (found && found.level.z + item.heightMm > layout.humanReachMm && found.level.z + item.heightMm > layout.forkliftReachMm) {
    errors.push("الارتفاع خارج مدى وصول الإنسان والرافعة");
  } else if (found && found.level.z > layout.humanReachMm) {
    warnings.push("يتطلب رافعة للوصول");
  }
  const cap = bin.maxVolumeMm3 || volumeMm3(bin.lengthMm, bin.widthMm, bin.heightMm);
  if (usedMm3 + volumeMm3(item.lengthMm, item.widthMm, item.heightMm) > cap) {
    errors.push("تجاوز سعة الحجم");
  }
  for (const ob of layout.obstacles) {
    if (
      boxesOverlap(
        { x: bin.x, y: bin.y, z: bin.z, l: bin.lengthMm, w: bin.widthMm, h: bin.heightMm },
        { x: ob.x, y: ob.y, z: ob.z, l: ob.lengthMm, w: ob.widthMm, h: ob.heightMm }
      )
    ) {
      errors.push("تصادم مع عائق في المخزن");
    }
  }
  const zone = found?.rack.zoneId ? layout.zones.find((z) => z.id === found.rack.zoneId) : undefined;
  if (zone?.allowedCategories.length && item.category && !zone.allowedCategories.includes(item.category)) {
    errors.push("قواعد المنطقة تمنع هذه الفئة");
  }
  return { ok: errors.length === 0, errors, warnings };
}

export function validatePlan(layout: WarehouseLayout, items: ScoreItem[], binIdByProduct: Record<string, string>): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const usedKg: Record<string, number> = {};
  const usedMm3: Record<string, number> = {};
  for (const item of items) {
    const binId = binIdByProduct[item.productId];
    if (!binId) {
      errors.push(`${item.name}: بلا موقع`);
      continue;
    }
    const found = findBin(layout, binId);
    if (!found) {
      errors.push(`${item.name}: باكية غير موجودة`);
      continue;
    }
    const r = validatePlacement(layout, item, found.bin, usedKg[binId] || 0, usedMm3[binId] || 0);
    errors.push(...r.errors.map((e) => `${item.name}: ${e}`));
    warnings.push(...r.warnings.map((e) => `${item.name}: ${e}`));
    usedKg[binId] = (usedKg[binId] || 0) + item.weightKg;
    usedMm3[binId] = (usedMm3[binId] || 0) + volumeMm3(item.lengthMm, item.widthMm, item.heightMm);
  }
  return { ok: errors.length === 0, errors, warnings };
}
