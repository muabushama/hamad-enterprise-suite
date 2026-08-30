import type { Bin, Level, Rack, VelocityClass, WarehouseLayout, Zone } from "@/lib/slotting/layoutStorage";
import { findBin } from "@/lib/slotting/layoutStorage";
import { volumeMm3 } from "@/lib/slotting/geometry";

export type ScoreBreakdown = {
  total: number;
  utilization: number;
  pickDistance: number;
  velocity: number;
  weightLevel: number;
  fragile: number;
  zone: number;
  compatibility: number;
  reasons: string[];
};

export type ScoreItem = {
  productId: string;
  sku: string;
  name: string;
  lengthMm: number;
  widthMm: number;
  heightMm: number;
  weightKg: number;
  fragile?: boolean;
  category?: string;
  velocity: VelocityClass;
};

function doorPoint(layout: WarehouseLayout): { x: number; y: number } {
  const d = layout.doors[0];
  return d ? { x: d.x, y: d.y } : { x: 0, y: layout.widthMm / 2 };
}

export function pickDistanceMm(layout: WarehouseLayout, bin: Bin): number {
  const door = doorPoint(layout);
  const dx = bin.x + bin.lengthMm / 2 - door.x;
  const dy = bin.y + bin.widthMm / 2 - door.y;
  return Math.hypot(dx, dy);
}

export function scoreBin(params: {
  layout: WarehouseLayout;
  item: ScoreItem;
  bin: Bin;
  usedWeightKg: number;
  usedMm3: number;
  mode: "fast" | "balanced" | "space" | "picking" | "reorg";
}): ScoreBreakdown {
  const { layout, item, bin, usedWeightKg, usedMm3, mode } = params;
  const found = findBin(layout, bin.id);
  const rack: Rack | undefined = found?.rack;
  const level: Level | undefined = found?.level;
  const zone: Zone | undefined = rack?.zoneId ? layout.zones.find((z) => z.id === rack.zoneId) : undefined;
  const reasons: string[] = [];

  const capVol = bin.maxVolumeMm3 || volumeMm3(bin.lengthMm, bin.widthMm, bin.heightMm);
  const itemVol = volumeMm3(item.lengthMm, item.widthMm, item.heightMm);
  const util = capVol > 0 ? (usedMm3 + itemVol) / capVol : 0;
  const utilization = Math.min(1, util) * 100;
  reasons.push(`استغلال الحجم ${Math.round(utilization)}%`);

  const dist = pickDistanceMm(layout, bin);
  const maxDist = Math.hypot(layout.lengthMm, layout.widthMm) || 1;
  const pickScore = (1 - dist / maxDist) * 100;
  reasons.push(`مسافة الالتقاط ${Math.round(dist / 1000)} م`);

  let velocity = 50;
  if (item.velocity === "A") {
    velocity = pickScore;
    reasons.push("صنف سريع — أقرب للممر/الباب أفضل");
  } else if (item.velocity === "C") {
    velocity = 100 - pickScore;
    reasons.push("صنف بطيء — المواقع البعيدة مقبولة");
  }

  const levelIndex = level?.index ?? 0;
  const maxLevels = rack?.levels.length || 1;
  let weightLevel = 50;
  if (item.weightKg >= 20) {
    weightLevel = (1 - levelIndex / Math.max(1, maxLevels - 1)) * 100;
    reasons.push("ثقيل — المستويات المنخفضة أفضل");
  } else if (item.fragile) {
    weightLevel = (levelIndex / Math.max(1, maxLevels - 1)) * 80 + 20;
    reasons.push("هش — مستوى أعلى يقلل الضغط");
  }

  const fragile = item.fragile ? 80 : 60;

  let zoneScore = 70;
  if (zone) {
    if (zone.allowedCategories.length && item.category && !zone.allowedCategories.includes(item.category)) {
      zoneScore = 0;
      reasons.push(`المنطقة «${zone.name}» لا تسمح بهذه الفئة`);
    } else if (zone.velocity === item.velocity) {
      zoneScore = 100;
      reasons.push(`توافق سرعة المنطقة ${zone.velocity}`);
    }
  }

  const remainW = bin.maxWeightKg - usedWeightKg - item.weightKg;
  const compatibility = remainW >= 0 ? 80 : 0;
  if (remainW < 0) reasons.push("تجاوز وزن الباكية");

  const weights =
    mode === "space"
      ? { utilization: 0.45, pickDistance: 0.1, velocity: 0.1, weightLevel: 0.1, fragile: 0.05, zone: 0.15, compatibility: 0.05 }
      : mode === "picking"
        ? { utilization: 0.1, pickDistance: 0.4, velocity: 0.25, weightLevel: 0.1, fragile: 0.05, zone: 0.05, compatibility: 0.05 }
        : mode === "fast"
          ? { utilization: 0.2, pickDistance: 0.3, velocity: 0.2, weightLevel: 0.1, fragile: 0.05, zone: 0.1, compatibility: 0.05 }
          : { utilization: 0.25, pickDistance: 0.2, velocity: 0.15, weightLevel: 0.15, fragile: 0.05, zone: 0.15, compatibility: 0.05 };

  const total =
    utilization * weights.utilization +
    pickScore * weights.pickDistance +
    velocity * weights.velocity +
    weightLevel * weights.weightLevel +
    fragile * weights.fragile +
    zoneScore * weights.zone +
    compatibility * weights.compatibility;

  return {
    total,
    utilization,
    pickDistance: pickScore,
    velocity,
    weightLevel,
    fragile,
    zone: zoneScore,
    compatibility,
    reasons,
  };
}
