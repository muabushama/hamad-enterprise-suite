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

/**
 * مخزن 1 — مستخرج من الرسم الهندسي (PDF) بمقياس 1782.70 وحدة/متر.
 * كل القيم بالمليمتر، والأصل (0,0) عند الركن الخلفي الأيسر لكل دور.
 */

/** جدار كصندوق: x,y ركن البداية · l الطول على محور X · w العرض على محور Y */
export type PlanWall = { x: number; y: number; l: number; w: number };

/** غرفة قابلة للتخزين داخل الدور */
export type PlanRoom = {
  id: string;
  name: string;
  x: number;
  y: number;
  lengthMm: number;
  widthMm: number;
  /** منور أو سلالم — لا يُسكَّن فيها */
  storable: boolean;
};

export type WarehousePlanFloor = {
  index: number;
  name: string;
  widthMm: number;
  depthMm: number;
  heightMm: number;
  walls: PlanWall[];
  rooms?: PlanRoom[];
};

/** ارتفاع الدور الصافي من الرسم */
export const FLOOR_HEIGHT_MM = 3000;

export const MOKHZAN1_FLOORS: WarehousePlanFloor[] = [
  {
    index: 0,
    name: "أرضي",
    widthMm: 9246,
    depthMm: 12070,
    heightMm: 3000,
    walls: [
      { x: 0, y: -60, l: 7377, w: 120 },
      { x: 8747, y: -60, l: 499, w: 120 },
      { x: 340, y: 290, l: 3358, w: 120 },
      { x: 4038, y: 290, l: 2882, w: 120 },
      { x: 340, y: 4090, l: 2221, w: 120 },
      { x: 5203, y: 4090, l: 1717, w: 120 },
      { x: 340, y: 4415, l: 2221, w: 120 },
      { x: 3582, y: 4415, l: 600, w: 120 },
      { x: 5332, y: 4415, l: 1928, w: 120 },
      { x: 5332, y: 5565, l: 454, w: 120 },
      { x: 1701, y: 6890, l: 2587, w: 120 },
      { x: 2087, y: 7215, l: 1974, w: 120 },
      { x: 5786, y: 7715, l: 2784, w: 120 },
      { x: 5332, y: 8040, l: 3224, w: 120 },
      { x: 1304, y: 8240, l: 556, w: 120 },
      { x: 1304, y: 8465, l: 511, w: 120 },
      { x: 2087, y: 9990, l: 1974, w: 120 },
      { x: 227, y: 10115, l: 1588, w: 120 },
      { x: 170, y: 10315, l: 3925, w: 120 },
      { x: -60, y: 0, l: 120, w: 8304 },
      { x: -60, y: 8531, l: 120, w: 1645 },
      { x: -60, y: 10403, l: 120, w: 1554 },
      { x: 115, y: 10380, l: 120, w: 1550 },
      { x: 165, y: 7283, l: 120, w: 1021 },
      { x: 165, y: 8531, l: 120, w: 1645 },
      { x: 290, y: 340, l: 120, w: 3801 },
      { x: 290, y: 4481, l: 120, w: 2462 },
      { x: 390, y: 6943, l: 120, w: 340 },
      { x: 1640, y: 6943, l: 120, w: 340 },
      { x: 1765, y: 8531, l: 120, w: 1645 },
      { x: 2015, y: 8304, l: 120, w: 1758 },
      { x: 2490, y: 4141, l: 120, w: 340 },
      { x: 3515, y: 4141, l: 120, w: 340 },
      { x: 3640, y: 340, l: 120, w: 3801 },
      { x: 3990, y: 340, l: 120, w: 3801 },
      { x: 3990, y: 7283, l: 120, w: 2779 },
      { x: 4040, y: 10380, l: 120, w: 1453 },
      { x: 4115, y: 4141, l: 120, w: 340 },
      { x: 4240, y: 6943, l: 120, w: 4682 },
      { x: 5140, y: 4141, l: 120, w: 340 },
      { x: 5265, y: 5621, l: 120, w: 2490 },
      { x: 5715, y: 5616, l: 120, w: 2155 },
      { x: 6865, y: 340, l: 120, w: 3801 },
      { x: 7190, y: 340, l: 120, w: 4141 },
      { x: 7315, y: 0, l: 120, w: 340 },
      { x: 8690, y: 0, l: 120, w: 340 },
    ],
  },
  {
    index: 1,
    name: "أول",
    widthMm: 9169,
    depthMm: 12870,
    heightMm: 3000,
    walls: [
      { x: 1691, y: -60, l: 5332, w: 120 },
      { x: 1803, y: 40, l: 5108, w: 120 },
      { x: 0, y: 840, l: 9169, w: 120 },
      { x: 338, y: 1165, l: 3611, w: 120 },
      { x: 4286, y: 1165, l: 4530, w: 120 },
      { x: 338, y: 4940, l: 2598, w: 120 },
      { x: 5299, y: 4940, l: 3355, w: 120 },
      { x: 338, y: 5290, l: 2598, w: 120 },
      { x: 3949, y: 5290, l: 337, w: 120 },
      { x: 5299, y: 5290, l: 3341, w: 120 },
      { x: 5287, y: 6415, l: 338, w: 120 },
      { x: 1687, y: 7715, l: 2566, w: 120 },
      { x: 2070, y: 8065, l: 1958, w: 120 },
      { x: 5625, y: 8540, l: 2874, w: 120 },
      { x: 5287, y: 8890, l: 3197, w: 120 },
      { x: 1294, y: 9065, l: 551, w: 120 },
      { x: 1294, y: 9290, l: 506, w: 120 },
      { x: 2070, y: 10815, l: 1958, w: 120 },
      { x: 225, y: 10940, l: 1575, w: 120 },
      { x: 169, y: 11140, l: 3892, w: 120 },
      { x: -60, y: 900, l: 120, w: 8235 },
      { x: -60, y: 9360, l: 120, w: 1631 },
      { x: -60, y: 11216, l: 120, w: 1542 },
      { x: 115, y: 11194, l: 120, w: 1537 },
      { x: 165, y: 8123, l: 120, w: 1012 },
      { x: 165, y: 9360, l: 120, w: 1631 },
      { x: 290, y: 1237, l: 120, w: 3769 },
      { x: 290, y: 5344, l: 120, w: 2441 },
      { x: 390, y: 7785, l: 120, w: 338 },
      { x: 1615, y: 7785, l: 120, w: 338 },
      { x: 1640, y: 0, l: 120, w: 900 },
      { x: 1740, y: 112, l: 120, w: 788 },
      { x: 1740, y: 9360, l: 120, w: 1631 },
      { x: 2015, y: 9135, l: 120, w: 1744 },
      { x: 2865, y: 5006, l: 120, w: 338 },
      { x: 3890, y: 1237, l: 120, w: 4107 },
      { x: 3965, y: 8123, l: 120, w: 2756 },
      { x: 3990, y: 11194, l: 120, w: 1441 },
      { x: 4190, y: 8123, l: 120, w: 4305 },
      { x: 4215, y: 1237, l: 120, w: 4107 },
      { x: 4215, y: 7785, l: 120, w: 338 },
      { x: 5215, y: 6474, l: 120, w: 2470 },
      { x: 5240, y: 5006, l: 120, w: 338 },
      { x: 5565, y: 6469, l: 120, w: 2137 },
      { x: 6840, y: 112, l: 120, w: 788 },
      { x: 6965, y: 0, l: 120, w: 900 },
    ],
  },
  {
    index: 2,
    name: "ثاني",
    widthMm: 9208,
    depthMm: 12870,
    heightMm: 3000,
    walls: [
      { x: 982, y: -60, l: 8226, w: 120 },
      { x: 1094, y: 65, l: 2855, w: 120 },
      { x: 4286, y: 190, l: 4573, w: 120 },
      { x: 0, y: 840, l: 3949, w: 120 },
      { x: 338, y: 1165, l: 3611, w: 120 },
      { x: 338, y: 4940, l: 2490, w: 120 },
      { x: 5299, y: 4940, l: 3355, w: 120 },
      { x: 338, y: 5290, l: 2490, w: 120 },
      { x: 3785, y: 5290, l: 501, w: 120 },
      { x: 5299, y: 5290, l: 3341, w: 120 },
      { x: 5287, y: 6415, l: 338, w: 120 },
      { x: 1687, y: 7715, l: 2566, w: 120 },
      { x: 2070, y: 8065, l: 1958, w: 120 },
      { x: 5625, y: 8540, l: 2874, w: 120 },
      { x: 5287, y: 8890, l: 3198, w: 120 },
      { x: 1294, y: 9065, l: 551, w: 120 },
      { x: 1294, y: 9290, l: 506, w: 120 },
      { x: 2070, y: 10815, l: 1958, w: 120 },
      { x: 225, y: 10940, l: 1575, w: 120 },
      { x: 169, y: 11140, l: 3892, w: 120 },
      { x: -60, y: 900, l: 120, w: 8236 },
      { x: -60, y: 9361, l: 120, w: 1631 },
      { x: -60, y: 11217, l: 120, w: 1541 },
      { x: 115, y: 11194, l: 120, w: 1537 },
      { x: 165, y: 8123, l: 120, w: 1013 },
      { x: 165, y: 9361, l: 120, w: 1631 },
      { x: 290, y: 1237, l: 120, w: 3769 },
      { x: 290, y: 5344, l: 120, w: 2441 },
      { x: 390, y: 7785, l: 120, w: 338 },
      { x: 915, y: 0, l: 120, w: 900 },
      { x: 1040, y: 113, l: 120, w: 787 },
      { x: 1615, y: 7785, l: 120, w: 338 },
      { x: 1740, y: 9361, l: 120, w: 1631 },
      { x: 2015, y: 9136, l: 120, w: 1743 },
      { x: 2765, y: 5006, l: 120, w: 338 },
      { x: 3790, y: 5006, l: 120, w: 338 },
      { x: 3890, y: 0, l: 120, w: 900 },
      { x: 3890, y: 1237, l: 120, w: 3769 },
      { x: 3965, y: 8123, l: 120, w: 2756 },
      { x: 3990, y: 11194, l: 120, w: 1441 },
      { x: 4190, y: 8123, l: 120, w: 4305 },
      { x: 4215, y: 248, l: 120, w: 5096 },
      { x: 4215, y: 7785, l: 120, w: 338 },
      { x: 5215, y: 6475, l: 120, w: 2469 },
      { x: 5240, y: 5006, l: 120, w: 338 },
      { x: 5565, y: 6469, l: 120, w: 2138 },
    ],
  },
];

/** الغرف كما هي مقيسة على الرسم (الأبعاد المكتوبة بالعربي على المخطط) */
const ROOMS_BY_FLOOR: Record<number, PlanRoom[]> = {
  0: [
    { id: "G-A", name: "مخزن أمامي", x: 340, y: 290, lengthMm: 3630, widthMm: 2100, storable: true },
    { id: "G-VOID", name: "منور", x: 4400, y: 290, lengthMm: 3460, widthMm: 1270, storable: false },
    { id: "G-B", name: "غرفة جانبية", x: 4400, y: 2000, lengthMm: 1740, widthMm: 2450, storable: true },
    { id: "G-WC", name: "دورة مياه", x: 6400, y: 2000, lengthMm: 1400, widthMm: 1450, storable: false },
    { id: "G-STR", name: "سلالم", x: 340, y: 3000, lengthMm: 2450, widthMm: 2300, storable: false },
    { id: "G-HALL", name: "صالة", x: 3100, y: 4300, lengthMm: 4400, widthMm: 3170, storable: true },
    { id: "G-C", name: "مخزن يسار", x: 1300, y: 8000, lengthMm: 2540, widthMm: 3250, storable: true },
    { id: "G-D", name: "مخزن يمين", x: 4100, y: 8000, lengthMm: 2960, widthMm: 3250, storable: true },
  ],
  1: [
    { id: "F1-A", name: "مخزن أمامي", x: 340, y: 290, lengthMm: 3630, widthMm: 2100, storable: true },
    { id: "F1-VOID", name: "منور", x: 4400, y: 290, lengthMm: 3460, widthMm: 1270, storable: false },
    { id: "F1-B", name: "غرفة جانبية", x: 4400, y: 2000, lengthMm: 1740, widthMm: 2450, storable: true },
    { id: "F1-WC", name: "دورة مياه", x: 6400, y: 2000, lengthMm: 1400, widthMm: 1450, storable: false },
    { id: "F1-STR", name: "سلالم", x: 340, y: 3000, lengthMm: 2450, widthMm: 2300, storable: false },
    { id: "F1-HALL", name: "صالة", x: 3100, y: 4300, lengthMm: 4400, widthMm: 3170, storable: true },
    { id: "F1-C", name: "مخزن يسار", x: 600, y: 8000, lengthMm: 3880, widthMm: 3250, storable: true },
    { id: "F1-D", name: "مخزن يمين", x: 4800, y: 8000, lengthMm: 3210, widthMm: 3250, storable: true },
    { id: "F1-BAL", name: "بلكونة", x: 2200, y: 11170, lengthMm: 4540, widthMm: 1700, storable: false },
  ],
  2: [
    { id: "F2-A", name: "مخزن أمامي", x: 340, y: 290, lengthMm: 3630, widthMm: 2100, storable: true },
    { id: "F2-VOID", name: "منور", x: 4400, y: 290, lengthMm: 3460, widthMm: 1270, storable: false },
    { id: "F2-B", name: "غرفة جانبية", x: 4400, y: 2000, lengthMm: 1740, widthMm: 2450, storable: true },
    { id: "F2-WC", name: "دورة مياه", x: 6400, y: 2000, lengthMm: 1400, widthMm: 1450, storable: false },
    { id: "F2-STR", name: "سلالم", x: 340, y: 3000, lengthMm: 2450, widthMm: 2300, storable: false },
    { id: "F2-HALL", name: "صالة", x: 3100, y: 4300, lengthMm: 4400, widthMm: 3170, storable: true },
    { id: "F2-C", name: "مخزن كبير", x: 600, y: 7800, lengthMm: 3970, widthMm: 4130, storable: true },
    { id: "F2-D", name: "مخزن يمين", x: 4800, y: 8000, lengthMm: 3210, widthMm: 3250, storable: true },
    { id: "F2-BAL", name: "بلكونة", x: 4200, y: 11170, lengthMm: 2540, widthMm: 1700, storable: false },
  ],
};

export function planFloors(): WarehousePlanFloor[] {
  return MOKHZAN1_FLOORS.map((f) => ({ ...f, rooms: ROOMS_BY_FLOOR[f.index] || [] }));
}

const ZONE_COLORS = ["#0ea5e9", "#10b981", "#f59e0b", "#8b5cf6", "#ef4444", "#14b8a6", "#6366f1", "#ec4899"];

/** جدران الدور كعوائق للمحرك والعرض ثلاثي الأبعاد */
function wallObstacles(floor: WarehousePlanFloor): Obstacle[] {
  return floor.walls.map((w, i) => ({
    id: `OB-F${floor.index}-W${i}`,
    kind: "wall" as const,
    x: Math.max(0, w.x),
    y: Math.max(0, w.y),
    z: 0,
    lengthMm: w.l,
    widthMm: w.w,
    heightMm: floor.heightMm,
  }));
}

/** غرف غير قابلة للتخزين (منور/سلالم/حمام) كمناطق ممنوعة */
function forbiddenObstacles(floor: WarehousePlanFloor): Obstacle[] {
  return (floor.rooms || [])
    .filter((r) => !r.storable)
    .map((r) => ({
      id: `OB-F${floor.index}-${r.id}`,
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

function zonesOf(floor: WarehousePlanFloor): Zone[] {
  return (floor.rooms || [])
    .filter((r) => r.storable)
    .map((r, i) => ({
      id: `Z-F${floor.index}-${r.id}`,
      name: `${r.name} — الدور ${floor.name}`,
      x: r.x,
      y: r.y,
      lengthMm: r.lengthMm,
      widthMm: r.widthMm,
      heightMm: floor.heightMm,
      allowedCategories: [],
      velocity: (floor.index === 0 ? "A" : floor.index === 1 ? "B" : "C") as Zone["velocity"],
      policy: "FIFO" as const,
      color: ZONE_COLORS[i % ZONE_COLORS.length],
    }));
}

/** يولّد رفوف داخل غرفة مع مراعاة ممر الخدمة */
function racksInZone(zone: Zone, floorIndex: number, opts: { levels: number; levelH: number; aisle: number; rackDepth: number }): Rack[] {
  const { levels, levelH, aisle, rackDepth } = opts;
  const racks: Rack[] = [];
  const usableL = zone.lengthMm - 200;
  const usableW = zone.widthMm - 200;
  if (usableL < 600 || usableW < rackDepth) return racks;

  const rowPitch = rackDepth + aisle;
  const rowCount = Math.max(1, Math.floor((usableW + aisle) / rowPitch));
  const rackLen = Math.min(2400, usableL);
  const perRow = Math.max(1, Math.floor(usableL / rackLen));

  let n = 1;
  for (let r = 0; r < rowCount; r++) {
    for (let c = 0; c < perRow; c++) {
      const code = `F${floorIndex}-${zone.id.split("-").pop()}-${String(n).padStart(2, "0")}`;
      const x = zone.x + 100 + c * rackLen;
      const y = zone.y + 100 + r * rowPitch;
      const levelRows: Level[] = [];
      const binsPerLevel = Math.max(1, Math.round(rackLen / 800));
      const binL = Math.floor(rackLen / binsPerLevel);
      for (let lv = 0; lv < levels; lv++) {
        const bins: Bin[] = [];
        for (let b = 0; b < binsPerLevel; b++) {
          bins.push({
            id: `BIN-${code}-${lv}-${b}`,
            code: generateBinCode(code, lv + 1, b + 1),
            x: x + b * binL,
            y,
            z: lv * levelH,
            lengthMm: binL,
            widthMm: rackDepth,
            heightMm: levelH,
            maxWeightKg: 400,
            maxVolumeMm3: binL * rackDepth * levelH,
          });
        }
        levelRows.push({
          id: `LV-${code}-${lv}`,
          index: lv,
          z: lv * levelH,
          heightMm: levelH,
          maxWeightKg: 1200,
          bins,
        });
      }
      racks.push({
        id: `RK-${code}`,
        code,
        zoneId: zone.id,
        x,
        y,
        lengthMm: rackLen,
        widthMm: rackDepth,
        heightMm: levels * levelH,
        levels: levelRows,
      });
      n += 1;
    }
  }
  return racks;
}

export type BuildPlanOptions = {
  /** عدد مستويات الرف — افتراضي 3 */
  levels?: number;
  /** ارتفاع المستوى مم — افتراضي 800 */
  levelHeightMm?: number;
  /** عرض ممر الخدمة مم — افتراضي 900 (مشاة) */
  aisleMm?: number;
  /** عمق الرف مم — افتراضي 600 */
  rackDepthMm?: number;
};

/** يبني تخطيط دور واحد جاهز لمحرك التسكين والعرض ثلاثي الأبعاد */
export function buildFloorLayout(
  warehouseId: string,
  floor: WarehousePlanFloor,
  opts: BuildPlanOptions = {},
): WarehouseLayout {
  const levels = opts.levels ?? 3;
  const levelH = opts.levelHeightMm ?? 800;
  const aisle = opts.aisleMm ?? 900;
  const rackDepth = opts.rackDepthMm ?? 600;

  const base = emptyLayout(warehouseId, `مخزن 1 — الدور ${floor.name}`);
  const zones = zonesOf(floor);
  const racks = zones.flatMap((z) => racksInZone(z, floor.index, { levels, levelH, aisle, rackDepth }));

  return {
    ...base,
    id: `WL-MK1-F${floor.index}`,
    name: `مخزن 1 — الدور ${floor.name}`,
    unit: "mm",
    lengthMm: floor.widthMm,
    widthMm: floor.depthMm,
    heightMm: floor.heightMm,
    aisleMinMm: aisle,
    humanReachMm: 1800,
    forkliftReachMm: 0,
    doors: [{ id: `door-F${floor.index}`, x: 0, y: Math.round(floor.depthMm / 2), widthMm: 1000 }],
    exits: [{ id: `exit-F${floor.index}`, x: floor.widthMm, y: Math.round(floor.depthMm / 2), widthMm: 900 }],
    zones,
    racks,
    obstacles: [...wallObstacles(floor), ...forbiddenObstacles(floor)],
  };
}

/** يبني تخطيطات الأدوار الثلاثة */
export function buildMokhzan1Layouts(warehouseId: string, opts: BuildPlanOptions = {}): WarehouseLayout[] {
  return planFloors().map((f) => buildFloorLayout(warehouseId, f, opts));
}

/** ملخص المساحات لكل دور */
export function planSummary() {
  return planFloors().map((f) => {
    const rooms = f.rooms || [];
    const storable = rooms.filter((r) => r.storable);
    const areaM2 = (f.widthMm * f.depthMm) / 1_000_000;
    const usableM2 = storable.reduce((s, r) => s + (r.lengthMm * r.widthMm) / 1_000_000, 0);
    return {
      floor: f.name,
      index: f.index,
      widthM: +(f.widthMm / 1000).toFixed(2),
      depthM: +(f.depthMm / 1000).toFixed(2),
      areaM2: +areaM2.toFixed(1),
      usableM2: +usableM2.toFixed(1),
      rooms: rooms.length,
      storableRooms: storable.length,
    };
  });
}
