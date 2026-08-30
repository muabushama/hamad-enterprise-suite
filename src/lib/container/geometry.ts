import type { FreeSpace, Orientation, PackedBlock, ShipmentLine } from "@/lib/container/engineTypes";

/** كل تباديل المحاور الستة مع دوران تقريبي للعرض */
const ORIENTATION_DEFS: Array<{
  code: string;
  pick: (l: number, w: number, h: number) => [number, number, number];
  rotation: { x: number; y: number; z: number };
}> = [
  { code: "LWH", pick: (l, w, h) => [l, w, h], rotation: { x: 0, y: 0, z: 0 } },
  { code: "LHW", pick: (l, w, h) => [l, h, w], rotation: { x: 90, y: 0, z: 0 } },
  { code: "WLH", pick: (l, w, h) => [w, l, h], rotation: { x: 0, y: 0, z: 90 } },
  { code: "WHL", pick: (l, w, h) => [w, h, l], rotation: { x: 90, y: 0, z: 90 } },
  { code: "HLW", pick: (l, w, h) => [h, l, w], rotation: { x: 0, y: 90, z: 0 } },
  { code: "HWL", pick: (l, w, h) => [h, w, l], rotation: { x: 0, y: 90, z: 90 } },
];

/**
 * الاتجاهات المسموح بها لصنف.
 * keepUpright يمنع أي اتجاه يغيّر المحور الرأسي (يجب أن يبقى الارتفاع هو الارتفاع).
 */
export function allowedOrientations(line: ShipmentLine): Orientation[] {
  const all = ORIENTATION_DEFS.map((def) => {
    const [l, w, h] = def.pick(line.lengthMm, line.widthMm, line.heightMm);
    return { code: def.code, l, w, h, rotation: def.rotation };
  });

  let list = all;

  if (line.keepUpright) {
    // الارتفاع الأصلي يبقى على المحور Z → LWH و WLH فقط
    list = list.filter((o) => o.code === "LWH" || o.code === "WLH");
  } else if (!line.rotationAllowed) {
    list = list.filter((o) => o.code === "LWH");
  }

  if (line.allowedOrientations && line.allowedOrientations.length) {
    const set = new Set(line.allowedOrientations);
    const filtered = list.filter((o) => set.has(o.code));
    if (filtered.length) list = filtered;
  }

  // إزالة التكرار الناتج عن أبعاد متساوية
  const seen = new Set<string>();
  const unique: Orientation[] = [];
  for (const o of list) {
    const key = `${o.l}x${o.w}x${o.h}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(o);
  }
  return unique.length ? unique : [all[0]];
}

/** تصادم صندوقين محوريين — تلامس الأسطح ليس تصادماً */
export function boxesOverlap(
  a: { x: number; y: number; z: number; l: number; w: number; h: number },
  b: { x: number; y: number; z: number; l: number; w: number; h: number }
): boolean {
  return (
    a.x < b.x + b.l &&
    b.x < a.x + a.l &&
    a.y < b.y + b.w &&
    b.y < a.y + a.w &&
    a.z < b.z + b.h &&
    b.z < a.z + a.h
  );
}

export function blockBox(b: PackedBlock): { x: number; y: number; z: number; l: number; w: number; h: number } {
  return { x: b.x, y: b.y, z: b.z, l: b.blockL, w: b.blockW, h: b.blockH };
}

/** مساحة التداخل في المستوى الأفقي */
export function overlapAreaXY(
  a: { x: number; y: number; l: number; w: number },
  b: { x: number; y: number; l: number; w: number }
): number {
  const dx = Math.min(a.x + a.l, b.x + b.l) - Math.max(a.x, b.x);
  const dy = Math.min(a.y + a.w, b.y + b.w) - Math.max(a.y, b.y);
  if (dx <= 0 || dy <= 0) return 0;
  return dx * dy;
}

export function spaceVolume(s: FreeSpace): number {
  return s.l * s.w * s.h;
}

/** هل المساحة أ داخل المساحة ب تماماً؟ */
export function spaceContains(outer: FreeSpace, inner: FreeSpace): boolean {
  return (
    outer.x <= inner.x &&
    outer.y <= inner.y &&
    outer.z <= inner.z &&
    outer.x + outer.l >= inner.x + inner.l &&
    outer.y + outer.w >= inner.y + inner.w &&
    outer.z + outer.h >= inner.z + inner.h
  );
}

const MIN_USEFUL_MM = 40;

/**
 * تقسيم مساحة حرة بعد وضع صندوق داخلها — يولّد حتى 6 مساحات قصوى.
 * لو لا يوجد تداخل تُعاد المساحة كما هي.
 */
export function splitFreeSpace(space: FreeSpace, box: FreeSpace): FreeSpace[] {
  if (!boxesOverlap(space, box)) return [space];

  const out: FreeSpace[] = [];
  const push = (s: FreeSpace) => {
    if (s.l >= MIN_USEFUL_MM && s.w >= MIN_USEFUL_MM && s.h >= MIN_USEFUL_MM) out.push(s);
  };

  // أمام الصندوق على محور الطول
  if (box.x > space.x) {
    push({ x: space.x, y: space.y, z: space.z, l: box.x - space.x, w: space.w, h: space.h });
  }
  // خلف الصندوق على محور الطول
  const boxRight = box.x + box.l;
  if (boxRight < space.x + space.l) {
    push({ x: boxRight, y: space.y, z: space.z, l: space.x + space.l - boxRight, w: space.w, h: space.h });
  }
  // جانب على محور العرض
  if (box.y > space.y) {
    push({ x: space.x, y: space.y, z: space.z, l: space.l, w: box.y - space.y, h: space.h });
  }
  const boxFar = box.y + box.w;
  if (boxFar < space.y + space.w) {
    push({ x: space.x, y: boxFar, z: space.z, l: space.l, w: space.y + space.w - boxFar, h: space.h });
  }
  // أسفل
  if (box.z > space.z) {
    push({ x: space.x, y: space.y, z: space.z, l: space.l, w: space.w, h: box.z - space.z });
  }
  // أعلى
  const boxTop = box.z + box.h;
  if (boxTop < space.z + space.h) {
    push({ x: space.x, y: space.y, z: boxTop, l: space.l, w: space.w, h: space.z + space.h - boxTop });
  }

  return out;
}

/** يحذف المساحات المتضمَّنة داخل غيرها ويحدّ من العدد للأداء */
export function pruneFreeSpaces(spaces: FreeSpace[], limit = 260): FreeSpace[] {
  const sorted = [...spaces].sort((a, b) => spaceVolume(b) - spaceVolume(a));
  const kept: FreeSpace[] = [];
  for (const s of sorted) {
    if (spaceVolume(s) <= 0) continue;
    let contained = false;
    for (const k of kept) {
      if (spaceContains(k, s)) {
        contained = true;
        break;
      }
    }
    if (!contained) kept.push(s);
    if (kept.length >= limit) break;
  }
  return kept;
}

/** تحديث قائمة المساحات الحرة بعد وضع كتلة */
export function applyBoxToFreeSpaces(spaces: FreeSpace[], box: FreeSpace): FreeSpace[] {
  const next: FreeSpace[] = [];
  for (const s of spaces) {
    if (!boxesOverlap(s, box)) {
      next.push(s);
      continue;
    }
    next.push(...splitFreeSpace(s, box));
  }
  return pruneFreeSpaces(next);
}

/** توليد القطع المفردة من كتلة (للعرض والتقارير) */
export function expandBlock(b: PackedBlock) {
  const items: Array<{
    key: string;
    x: number;
    y: number;
    z: number;
  }> = [];
  for (let iz = 0; iz < b.nz; iz++) {
    for (let iy = 0; iy < b.ny; iy++) {
      for (let ix = 0; ix < b.nx; ix++) {
        items.push({
          key: `${b.id}-${ix}-${iy}-${iz}`,
          x: b.x + ix * b.itemL,
          y: b.y + iy * b.itemW,
          z: b.z + iz * b.itemH,
        });
      }
    }
  }
  return items;
}
