import { markSystemDataActive } from "@/lib/systemDataBackup";
import { readBusinessRaw, writeBusinessRaw } from "@/lib/erpStore";

const LAYOUT_KEY = "erp_warehouse_layouts_v1";
const LOC_KEY = "erp_product_locations_v1";
const HIST_KEY = "erp_location_history_v1";
const PLAN_KEY = "erp_slotting_plans_v1";
const RULES_KEY = "erp_slotting_rules_v1";

export type SlottingPolicy = "FIFO" | "FEFO" | "none";
export type VelocityClass = "A" | "B" | "C";

export type WarehouseLayout = {
  id: string;
  warehouseId: string;
  name: string;
  /** الرسمة الهندسية اللي اتبنى منها التخطيط */
  planId?: string;
  floorIndex?: number;
  floorName?: string;
  lengthMm: number;
  widthMm: number;
  heightMm: number;
  aisleMinMm: number;
  humanReachMm: number;
  forkliftReachMm: number;
  unit: "mm" | "cm" | "m";
  doors: { id: string; x: number; y: number; widthMm: number }[];
  exits: { id: string; x: number; y: number; widthMm: number }[];
  zones: Zone[];
  racks: Rack[];
  obstacles: Obstacle[];
  createdAt: string;
  updatedAt: string;
};

export type Zone = {
  id: string;
  name: string;
  x: number;
  y: number;
  lengthMm: number;
  widthMm: number;
  heightMm: number;
  allowedCategories: string[];
  velocity: VelocityClass;
  policy: SlottingPolicy;
  color?: string;
};

export type Rack = {
  id: string;
  code: string;
  zoneId?: string;
  warehouseSlotId?: string;
  x: number;
  y: number;
  lengthMm: number;
  widthMm: number;
  heightMm: number;
  levels: Level[];
};

export type Level = {
  id: string;
  index: number;
  z: number;
  heightMm: number;
  maxWeightKg: number;
  bins: Bin[];
};

export type Bin = {
  id: string;
  code: string;
  x: number;
  y: number;
  z: number;
  lengthMm: number;
  widthMm: number;
  heightMm: number;
  maxWeightKg: number;
  maxVolumeMm3: number;
};

export type Obstacle = {
  id: string;
  kind: "column" | "wall" | "hvac" | "forbidden";
  x: number;
  y: number;
  z: number;
  lengthMm: number;
  widthMm: number;
  heightMm: number;
  label?: string;
};

export type ProductLocation = {
  id: string;
  productId: string;
  sku: string;
  name: string;
  layoutId: string;
  binId: string;
  qty: number;
  locked?: boolean;
  reason?: string;
  updatedAt: string;
};

export type LocationHistory = {
  id: string;
  productId: string;
  sku: string;
  fromBinId?: string;
  toBinId?: string;
  qty: number;
  user?: string;
  reason?: string;
  at: string;
};

export type SlottingPlan = {
  id: string;
  layoutId: string;
  mode: SlottingMode;
  createdAt: string;
  status: "draft" | "approved" | "revised";
  revisionOf?: string;
  placements: PlannedPlacement[];
  score: number;
  notes?: string;
};

export type PlannedPlacement = {
  productId: string;
  sku: string;
  name: string;
  binId: string;
  qty: number;
  score: number;
  reasons: string[];
  orientation: string;
  lengthMm: number;
  widthMm: number;
  heightMm: number;
  weightKg: number;
};

export type SlottingMode = "fast" | "balanced" | "space" | "picking" | "reorg";

export type SlottingRules = {
  preferLowForHeavy: boolean;
  preferFrontForA: boolean;
  respectZoneCategories: boolean;
  minAisleMm: number;
};

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = readBusinessRaw(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as T;
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown) {
  void writeBusinessRaw(key, JSON.stringify(value));
  markSystemDataActive();
}

export function loadLayouts(): WarehouseLayout[] {
  return readJson<WarehouseLayout[]>(LAYOUT_KEY, []);
}

export function saveLayouts(rows: WarehouseLayout[]) {
  writeJson(LAYOUT_KEY, rows);
}

export function upsertLayout(row: WarehouseLayout) {
  const rows = loadLayouts();
  const idx = rows.findIndex((r) => r.id === row.id);
  const next = { ...row, updatedAt: new Date().toISOString() };
  if (idx >= 0) rows[idx] = next;
  else rows.unshift(next);
  saveLayouts(rows);
  return next;
}

export function layoutByWarehouse(warehouseId: string, aliases: string[] = []): WarehouseLayout | undefined {
  return layoutsByWarehouse(warehouseId, aliases)[0];
}

/** كل أدوار المخزن مرتبة من الأسفل للأعلى — يطابق المعرّف أو الكود أو الاسم */
export function layoutsByWarehouse(warehouseId: string, aliases: string[] = []): WarehouseLayout[] {
  const keys = new Set(
    [warehouseId, ...aliases].map((k) => String(k || "").trim()).filter(Boolean),
  );
  if (!keys.size) return [];
  return loadLayouts()
    .filter((l) => keys.has(String(l.warehouseId || "").trim()))
    .sort((a, b) => (a.floorIndex ?? 0) - (b.floorIndex ?? 0));
}

/**
 * يستبدل كل تخطيطات المخزن بتخطيطات جديدة. التسكينات القديمة ما بتتمسحش:
 * اللي كود باكيته موجود في الرسم الجديد يفضل فيها، والباقي يتنقل لأول باكية فاضية.
 */
export function replaceWarehouseLayouts(warehouseId: string, next: WarehouseLayout[]) {
  const all = loadLayouts();
  const oldIds = new Set(all.filter((l) => l.warehouseId === warehouseId).map((l) => l.id));
  const oldBins = new Map<string, Bin>();
  for (const l of all) if (oldIds.has(l.id)) for (const b of allBins(l)) oldBins.set(b.id, b);
  const now = new Date().toISOString();
  saveLayouts([...next.map((l) => ({ ...l, updatedAt: now })), ...all.filter((l) => !oldIds.has(l.id))]);

  const newBins = next.flatMap((l) => allBins(l).map((bin) => ({ bin, layoutId: l.id })));
  const byCode = new Map(newBins.map((x) => [x.bin.code, x]));
  const byId = new Map(newBins.map((x) => [x.bin.id, x]));
  const rows = loadProductLocations();
  const taken = new Set(rows.filter((r) => byId.has(r.binId)).map((r) => r.binId));
  let kept = 0;
  let moved = 0;
  const out = rows.map((r) => {
    if (!oldIds.has(r.layoutId) && !oldBins.has(r.binId)) return r;
    const same = byId.get(r.binId) || byCode.get(oldBins.get(r.binId)?.code || "");
    if (same) {
      kept += 1;
      taken.add(same.bin.id);
      return { ...r, layoutId: same.layoutId, binId: same.bin.id, updatedAt: now };
    }
    const free = newBins.find((x) => !taken.has(x.bin.id));
    if (!free) return r;
    taken.add(free.bin.id);
    moved += 1;
    return { ...r, layoutId: free.layoutId, binId: free.bin.id, reason: "نُقل تلقائياً بعد استبدال الرسم", updatedAt: now };
  });
  if (kept || moved) {
    saveProductLocations(out);
    window.dispatchEvent(new Event("erp-product-locations-updated"));
  }
  return { kept, moved };
}

export function loadProductLocations(): ProductLocation[] {
  return readJson<ProductLocation[]>(LOC_KEY, []);
}

export function saveProductLocations(rows: ProductLocation[]) {
  writeJson(LOC_KEY, rows);
}

export function findBinByLabels(
  layout: WarehouseLayout,
  labels: { shelfName?: string; columnName?: string; bayName?: string; roomName?: string }
): Bin | null {
  const shelf = String(labels.shelfName || "").trim();
  const column = String(labels.columnName || "").trim();
  const bay = String(labels.bayName || "").trim();
  const room = String(labels.roomName || "").trim();
  const bins = allBins(layout);
  const byCode = bins.find((b) => b.code === shelf || b.id === shelf);
  if (byCode) return byCode;
  for (const rack of layout.racks) {
    const rackHit =
      (column && (rack.code === column || rack.id === column)) ||
      (bay && (rack.code === bay || rack.id === bay));
    const zoneHit = room && rack.zoneId === room;
    if (!rackHit && !zoneHit) continue;
    for (const level of rack.levels) {
      const bin = (shelf ? level.bins.find((b) => b.code === shelf) : undefined) || level.bins[0];
      if (bin) return bin;
    }
  }
  return bins[0] || null;
}

/** يسجّل تسكين يدوي في مواقع الذكاء الاصطناعي حتى تظهر نسبة الإشغال ثلاثية الأبعاد */
export function upsertProductLocationFromPlacement(input: {
  productId: string;
  sku: string;
  name: string;
  warehouseId?: string;
  warehouseName?: string;
  roomName?: string;
  bayName?: string;
  columnName?: string;
  shelfName?: string;
  qty: number;
}): ProductLocation | null {
  const layouts = loadLayouts();
  const floors = input.warehouseId ? layouts.filter((l) => l.warehouseId === input.warehouseId) : [];
  const candidates = floors.length
    ? floors
    : layouts.filter((l) => l.name === input.warehouseName).concat(layouts[0] ? [layouts[0]] : []);
  if (!candidates.length) return null;
  // الكود الصريح للباكية ممكن يكون في أي دور — نجرب كل الأدوار قبل ما نرجع للأول
  const shelf = String(input.shelfName || "").trim();
  const exact = shelf
    ? candidates
        .map((l) => ({ l, b: allBins(l).find((x) => x.code === shelf || x.id === shelf) }))
        .find((x) => x.b)
    : undefined;
  const layout = exact?.l || candidates[0];
  const bin = exact?.b || findBinByLabels(layout, input);
  if (!bin) return null;
  const now = new Date().toISOString();
  const qty = Math.max(1, Number(input.qty) || 1);
  const rows = loadProductLocations();
  const idx = rows.findIndex((row) => row.productId === input.productId && row.binId === bin.id);
  const next: ProductLocation = {
    id: `PL-${input.productId}-${bin.id}`,
    productId: input.productId,
    sku: input.sku,
    name: input.name,
    layoutId: layout.id,
    binId: bin.id,
    qty: idx >= 0 ? rows[idx].qty + qty : qty,
    reason: "تسكين يدوي",
    updatedAt: now,
  };
  if (idx >= 0) rows[idx] = next;
  else rows.unshift(next);
  saveProductLocations(rows);
  return next;
}

export function loadLocationHistory(): LocationHistory[] {
  return readJson<LocationHistory[]>(HIST_KEY, []);
}

export function appendLocationHistory(row: LocationHistory) {
  writeJson(HIST_KEY, [row, ...loadLocationHistory()].slice(0, 2000));
}

export function loadSlottingPlans(): SlottingPlan[] {
  return readJson<SlottingPlan[]>(PLAN_KEY, []);
}

export function saveSlottingPlans(rows: SlottingPlan[]) {
  writeJson(PLAN_KEY, rows);
}

export function loadSlottingRules(): SlottingRules {
  return readJson<SlottingRules>(RULES_KEY, {
    preferLowForHeavy: true,
    preferFrontForA: true,
    respectZoneCategories: true,
    minAisleMm: 1200,
  });
}

export function saveSlottingRules(rules: SlottingRules) {
  writeJson(RULES_KEY, rules);
}

export function allBins(layout: WarehouseLayout): Bin[] {
  return layout.racks.flatMap((r) => r.levels.flatMap((lv) => lv.bins));
}

export function findBin(layout: WarehouseLayout, binId: string): { rack: Rack; level: Level; bin: Bin } | null {
  for (const rack of layout.racks) {
    for (const level of rack.levels) {
      const bin = level.bins.find((b) => b.id === binId);
      if (bin) return { rack, level, bin };
    }
  }
  return null;
}

export function generateBinCode(rackCode: string, levelIndex: number, binIndex: number): string {
  return `${rackCode}-L${String(levelIndex).padStart(2, "0")}-B${String(binIndex).padStart(2, "0")}`;
}

export function emptyLayout(warehouseId: string, name: string): WarehouseLayout {
  const now = new Date().toISOString();
  return {
    id: `WL-${Date.now().toString(36)}`,
    warehouseId,
    name,
    lengthMm: 40000,
    widthMm: 25000,
    heightMm: 6000,
    aisleMinMm: 1200,
    humanReachMm: 1800,
    forkliftReachMm: 4500,
    unit: "mm",
    doors: [{ id: "door-1", x: 0, y: 12000, widthMm: 3000 }],
    exits: [{ id: "exit-1", x: 40000, y: 12000, widthMm: 2500 }],
    zones: [],
    racks: [],
    obstacles: [],
    createdAt: now,
    updatedAt: now,
  };
}

/** يولّد رفوف ومستويات وباكيات بأبعاد منتظمة */
export function generateRacks(params: {
  layout: WarehouseLayout;
  zoneId?: string;
  rows: number;
  racksPerRow: number;
  levels: number;
  binsPerLevel: number;
  rackL: number;
  rackW: number;
  rackGap: number;
  levelH: number;
  startX?: number;
  startY?: number;
}): WarehouseLayout {
  const { layout, rows, racksPerRow, levels, binsPerLevel, rackL, rackW, rackGap, levelH } = params;
  const startX = params.startX ?? 2000;
  const startY = params.startY ?? 2000;
  const racks: Rack[] = [];
  let n = 1;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < racksPerRow; c++) {
      const code = `A${String(n).padStart(2, "0")}`;
      const x = startX + c * (rackL + rackGap);
      const y = startY + r * (rackW + Math.max(layout.aisleMinMm, rackGap));
      const levelRows: Level[] = [];
      for (let lv = 0; lv < levels; lv++) {
        const z = lv * levelH;
        const bins: Bin[] = [];
        const binL = Math.max(200, Math.floor(rackL / binsPerLevel));
        for (let b = 0; b < binsPerLevel; b++) {
          bins.push({
            id: `BIN-${code}-${lv}-${b}`,
            code: generateBinCode(code, lv + 1, b + 1),
            x: x + b * binL,
            y,
            z,
            lengthMm: binL,
            widthMm: rackW,
            heightMm: levelH,
            maxWeightKg: 500,
            maxVolumeMm3: binL * rackW * levelH,
          });
        }
        levelRows.push({
          id: `LV-${code}-${lv}`,
          index: lv,
          z,
          heightMm: levelH,
          maxWeightKg: 2000,
          bins,
        });
      }
      racks.push({
        id: `RK-${code}`,
        code,
        zoneId: params.zoneId,
        x,
        y,
        lengthMm: rackL,
        widthMm: rackW,
        heightMm: levels * levelH,
        levels: levelRows,
      });
      n += 1;
    }
  }
  return { ...layout, racks: [...layout.racks, ...racks], updatedAt: new Date().toISOString() };
}
