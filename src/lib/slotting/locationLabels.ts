import type { Bin, Level, Rack, WarehouseLayout } from "@/lib/slotting/layoutStorage";
import { allBins, findBin } from "@/lib/slotting/layoutStorage";
import { volumeMm3 } from "@/lib/slotting/geometry";
import type { PlannedPlacement, ProductLocation } from "@/lib/slotting/layoutStorage";

export type BinLocationLabel = {
  warehouse: string;
  zoneName: string;
  rackCode: string;
  levelIndex: number;
  levelLetter: string;
  bayIndex: number;
  side: string;
  code: string;
  bin: Bin;
  rack: Rack;
  level: Level;
};

export type VisualZone = {
  id: string;
  name: string;
  x: number;
  y: number;
  lengthMm: number;
  widthMm: number;
  color: string;
};

const ZONE_PALETTE = ["#86efac", "#7dd3fc", "#c4b5fd", "#fde68a", "#fda4af"];

export function describeBinLocation(layout: WarehouseLayout, binId: string): BinLocationLabel | null {
  const found = findBin(layout, binId);
  if (!found) return null;
  const { rack, level, bin } = found;
  const bayIndex = Math.max(1, level.bins.findIndex((b) => b.id === binId) + 1);
  const zone = layout.zones.find((z) => z.id === rack.zoneId);
  const midY = rack.y + rack.widthMm / 2;
  const side = midY < layout.widthMm / 2 ? "أمامي" : "خلفي";
  return {
    warehouse: layout.name,
    zoneName: zone?.name || "منطقة التخزين",
    rackCode: rack.code,
    levelIndex: level.index + 1,
    levelLetter: String.fromCharCode(64 + Math.min(26, level.index + 1)),
    bayIndex,
    side,
    code: bin.code,
    bin,
    rack,
    level,
  };
}

/** مناطق أرضية للعرض — من المخطط أو تقسيم بصري واضح للمخزن */
export function visualZones(layout: WarehouseLayout): VisualZone[] {
  if (layout.zones.length) {
    return layout.zones.map((z, i) => ({
      id: z.id,
      name: z.name,
      x: z.x,
      y: z.y,
      lengthMm: z.lengthMm,
      widthMm: z.widthMm,
      color: z.color || ZONE_PALETTE[i % ZONE_PALETTE.length],
    }));
  }
  const L = layout.lengthMm;
  const W = layout.widthMm;
  return [
    { id: "vz-recv", name: "منطقة الاستلام", x: 0, y: 0, lengthMm: L * 0.22, widthMm: W * 0.45, color: "#86efac" },
    { id: "vz-unload", name: "منطقة التفريغ", x: 0, y: W * 0.55, lengthMm: L * 0.22, widthMm: W * 0.45, color: "#bbf7d0" },
    { id: "vz-prep", name: "منطقة التجهيز", x: L * 0.22, y: 0, lengthMm: L * 0.28, widthMm: W, color: "#93c5fd" },
    { id: "vz-ship", name: "منطقة الشحن", x: L * 0.78, y: 0, lengthMm: L * 0.22, widthMm: W, color: "#c4b5fd" },
  ];
}

export function occupiedBinIds(placements?: PlannedPlacement[], locations?: ProductLocation[]): Set<string> {
  const m = new Set<string>();
  for (const p of placements || []) m.add(p.binId);
  for (const l of locations || []) m.add(l.binId);
  return m;
}

export function emptyBins(layout: WarehouseLayout, occupied: Set<string>): Bin[] {
  return allBins(layout)
    .filter((b) => !occupied.has(b.id))
    .sort((a, b) => (b.maxVolumeMm3 || 0) - (a.maxVolumeMm3 || 0));
}

export function layoutKpis(
  layout: WarehouseLayout,
  occupied: Set<string>,
  locations: ProductLocation[],
  pendingCount: number
) {
  const bins = allBins(layout);
  const shelves = layout.racks.reduce((s, r) => s + r.levels.length, 0);
  const used = occupied.size;
  const usedPct = bins.length ? Math.round((used / bins.length) * 1000) / 10 : 0;
  const weightKg = locations.reduce((s, l) => s + Math.max(1, Number(l.qty) || 1), 0);
  const pieces = locations.reduce((s, l) => s + (Number(l.qty) || 0), 0) + pendingCount;
  return {
    weightKg,
    bins: bins.length,
    shelves,
    racks: layout.racks.length,
    usedPct,
    freePct: Math.max(0, Math.round((100 - usedPct) * 10) / 10),
    pieces,
    products: locations.length + pendingCount,
    pendingCount,
  };
}

export function binOccupancy(bin: Bin, locCount: number, weightKg: number) {
  const vol = bin.maxVolumeMm3 || volumeMm3(bin.lengthMm, bin.widthMm, bin.heightMm);
  const usedVol = locCount * volumeMm3(Math.min(bin.lengthMm, 400), Math.min(bin.widthMm, 300), Math.min(bin.heightMm, 250));
  return {
    volPct: Math.min(100, Math.round((usedVol / Math.max(1, vol)) * 100)),
    weightPct: Math.min(100, Math.round((weightKg / Math.max(1, bin.maxWeightKg)) * 100)),
  };
}
