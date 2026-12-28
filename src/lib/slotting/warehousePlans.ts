import {
  emptyLayout,
  generateBinCode,
  type Bin,
  type Level,
  type Obstacle,
  type Rack,
  type WarehouseLayout,
  type Zone,
} from "@/lib/slotting/layoutStorage";
import type { PlanBox, PlanRoom, WarehousePlan, WarehousePlanFloor } from "@/lib/slotting/plans/types";
import { SHOP_PLAN } from "@/lib/slotting/plans/shop";
import { DIAB_PLAN } from "@/lib/slotting/plans/diab";
import { FARA_PLAN } from "@/lib/slotting/plans/fara";
import { SERSAWYA_PLAN } from "@/lib/slotting/plans/sersawya";

export type { PlanBox, PlanRoom, WarehousePlan, WarehousePlanFloor } from "@/lib/slotting/plans/types";

export const WAREHOUSE_PLANS: WarehousePlan[] = [SHOP_PLAN, DIAB_PLAN, FARA_PLAN, SERSAWYA_PLAN];

export function planById(id: string): WarehousePlan | undefined {
  return WAREHOUSE_PLANS.find((p) => p.id === id);
}

const ZONE_COLORS = ["#0ea5e9", "#10b981", "#f59e0b", "#8b5cf6", "#ef4444", "#14b8a6", "#6366f1", "#ec4899"];
const BIN_PITCH_MM = 800;

export type BuildPlanOptions = {
  /** عدد مستويات الرف للغرف اللي مالهاش قطاع — افتراضي 4 */
  levels?: number;
  /** ارتفاع المستوى مم للغرف اللي مالهاش قطاع — افتراضي 700 */
  levelHeightMm?: number;
  /** عرض ممر الخدمة مم — افتراضي 900 */
  aisleMm?: number;
  /** عمق الرف مم للغرف اللي مالهاش قطاع — افتراضي 600 */
  rackDepthMm?: number;
};

export function layoutIdFor(plan: WarehousePlan, floor: WarehousePlanFloor): string {
  return `WL-${plan.code}-F${floor.index}`;
}

function wallObstacles(plan: WarehousePlan, floor: WarehousePlanFloor): Obstacle[] {
  return floor.walls.map(([x, y, l, w], i) => ({
    id: `OB-${plan.code}-F${floor.index}-W${i}`,
    kind: "wall" as const,
    x: Math.max(0, x),
    y: Math.max(0, y),
    z: 0,
    lengthMm: l,
    widthMm: w,
    heightMm: floor.heightMm,
  }));
}

function forbiddenObstacles(plan: WarehousePlan, floor: WarehousePlanFloor): Obstacle[] {
  return floor.rooms
    .filter((r) => !r.storable)
    .map((r) => ({
      id: `OB-${plan.code}-F${floor.index}-${r.id}`,
      kind: "forbidden" as const,
      x: r.x,
      y: r.y,
      z: 0,
      lengthMm: r.lengthMm,
      widthMm: r.widthMm,
      heightMm: floor.heightMm,
      label: r.name,
    }));
}

function zoneOf(plan: WarehousePlan, floor: WarehousePlanFloor, r: PlanRoom, i: number): Zone {
  return {
    id: `Z-${plan.code}-F${floor.index}-${r.id}`,
    name: `${r.name} — ${floor.name}`,
    x: r.x,
    y: r.y,
    lengthMm: r.lengthMm,
    widthMm: r.widthMm,
    heightMm: floor.heightMm,
    allowedCategories: [],
    velocity: (floor.index === 0 ? "A" : floor.index === 1 ? "B" : "C") as Zone["velocity"],
    policy: "FIFO",
    color: ZONE_COLORS[i % ZONE_COLORS.length],
  };
}

/** رف واحد بمستوياته وباكياته — الباكيات تتقسم على الضلع الطويل */
function makeRack(code: string, zoneId: string, box: PlanBox, levelsMm: number[]): Rack {
  const [x, y, l, w] = box;
  const alongX = l >= w;
  const run = alongX ? l : w;
  const binsPerLevel = Math.max(1, Math.round(run / BIN_PITCH_MM));
  const binRun = Math.floor(run / binsPerLevel);
  const levels: Level[] = [];
  let z = 0;
  levelsMm.forEach((h, lv) => {
    const bins: Bin[] = [];
    for (let b = 0; b < binsPerLevel; b++) {
      const bl = alongX ? binRun : l;
      const bw = alongX ? w : binRun;
      bins.push({
        id: `BIN-${code}-${lv}-${b}`,
        code: generateBinCode(code, lv + 1, b + 1),
        x: alongX ? x + b * binRun : x,
        y: alongX ? y : y + b * binRun,
        z,
        lengthMm: bl,
        widthMm: bw,
        heightMm: h,
        maxWeightKg: 300,
        maxVolumeMm3: bl * bw * h,
      });
    }
    levels.push({ id: `LV-${code}-${lv}`, index: lv, z, heightMm: h, maxWeightKg: 300 * binsPerLevel, bins });
    z += h;
  });
  return { id: `RK-${code}`, code, zoneId, x, y, lengthMm: l, widthMm: w, heightMm: z, levels };
}

/** للغرف اللي مالهاش رفوف مرسومة: صفوف رفوف بممر خدمة بينها */
function autoRackBoxes(zone: Zone, aisle: number, depth: number): PlanBox[] {
  const boxes: PlanBox[] = [];
  const usableL = zone.lengthMm - 200;
  const usableW = zone.widthMm - 200;
  if (usableL < 600 || usableW < depth) return boxes;
  const rowCount = Math.max(1, Math.floor((usableW + aisle) / (depth + aisle)));
  const rackLen = Math.min(2400, usableL);
  const perRow = Math.max(1, Math.floor(usableL / rackLen));
  for (let r = 0; r < rowCount; r++) {
    for (let c = 0; c < perRow; c++) {
      boxes.push([zone.x + 100 + c * rackLen, zone.y + 100 + r * (depth + aisle), rackLen, depth]);
    }
  }
  return boxes;
}

/** يبني تخطيط دور واحد جاهز لمحرك التسكين والعرض ثلاثي الأبعاد */
export function buildFloorLayout(
  warehouseId: string,
  plan: WarehousePlan,
  floor: WarehousePlanFloor,
  opts: BuildPlanOptions = {},
): WarehouseLayout {
  const autoLevels = Array.from({ length: Math.max(1, opts.levels ?? 4) }, () => opts.levelHeightMm ?? 700);
  const aisle = opts.aisleMm ?? 900;
  const depth = opts.rackDepthMm ?? 600;

  const storable = floor.rooms.filter((r) => r.storable);
  const zones = storable.map((r, i) => zoneOf(plan, floor, r, i));
  const racks: Rack[] = [];
  storable.forEach((room, i) => {
    const zone = zones[i];
    const drawn = room.racks && room.racks.length > 0;
    const boxes = drawn ? room.racks! : autoRackBoxes(zone, aisle, depth);
    const levels = drawn && room.levelsMm?.length ? room.levelsMm : autoLevels;
    boxes.forEach((box, n) => {
      const code = `${plan.code}${floor.index}-${room.id}-${String(n + 1).padStart(2, "0")}`;
      racks.push(makeRack(code, zone.id, box, levels));
    });
  });

  const base = emptyLayout(warehouseId, `${plan.name} — ${floor.name}`);
  return {
    ...base,
    id: layoutIdFor(plan, floor),
    planId: plan.id,
    floorIndex: floor.index,
    floorName: floor.name,
    lengthMm: floor.widthMm,
    widthMm: floor.depthMm,
    heightMm: floor.heightMm,
    aisleMinMm: aisle,
    humanReachMm: 1800,
    forkliftReachMm: 0,
    doors: [{ id: `door-F${floor.index}`, x: Math.round(floor.widthMm / 2), y: floor.depthMm, widthMm: 1000 }],
    exits: [{ id: `exit-F${floor.index}`, x: Math.round(floor.widthMm / 2), y: floor.depthMm, widthMm: 1000 }],
    zones,
    racks,
    obstacles: [...wallObstacles(plan, floor), ...forbiddenObstacles(plan, floor)],
  };
}

export function buildPlanLayouts(warehouseId: string, plan: WarehousePlan, opts: BuildPlanOptions = {}): WarehouseLayout[] {
  return plan.floors.map((f) => buildFloorLayout(warehouseId, plan, f, opts));
}

/** ملخص المساحات لكل دور */
export function planSummary(plan: WarehousePlan) {
  return plan.floors.map((f) => {
    const storable = f.rooms.filter((r) => r.storable);
    return {
      floor: f.name,
      index: f.index,
      widthM: +(f.widthMm / 1000).toFixed(2),
      depthM: +(f.depthMm / 1000).toFixed(2),
      areaM2: +((f.widthMm * f.depthMm) / 1_000_000).toFixed(1),
      usableM2: +storable.reduce((s, r) => s + (r.lengthMm * r.widthMm) / 1_000_000, 0).toFixed(1),
      rooms: f.rooms.length,
      storableRooms: storable.length,
      drawnRacks: storable.reduce((s, r) => s + (r.racks?.length || 0), 0),
    };
  });
}

/** مخزن السيستم اللي اسمه فيه كلمة من كلمات الرسمة */
export function guessWarehouseForPlan<T extends { id: string; name: string }>(plan: WarehousePlan, warehouses: T[]): T | undefined {
  return warehouses.find((w) => plan.match.some((m) => w.name.includes(m)));
}

/** الرسمة الهندسية المناسبة لاسم المخزن المختار */
export function guessPlanForWarehouse(warehouse: { name?: string; code?: string } | undefined): WarehousePlan | undefined {
  if (!warehouse) return undefined;
  const hay = `${warehouse.name || ""} ${warehouse.code || ""}`;
  return WAREHOUSE_PLANS.find((p) => p.match.some((m) => hay.includes(m)) || hay.includes(p.name));
}
