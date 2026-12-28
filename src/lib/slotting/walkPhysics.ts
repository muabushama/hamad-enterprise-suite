import { allBins, type Bin, type WarehouseLayout } from "@/lib/slotting/layoutStorage";

/** صندوق تصادم على الأرض بالمتر: x/z الركن، l على X، w على Z */
export type Collider = { x: number; z: number; l: number; w: number };

export const PLAYER_RADIUS_M = 0.22;
export const EYE_HEIGHT_M = 1.65;

const M = 1000;

export function buildColliders(layout: WarehouseLayout): Collider[] {
  const walls = layout.obstacles
    .filter((o) => o.kind === "wall" || o.kind === "column")
    .map((o) => ({ x: o.x / M, z: o.y / M, l: o.lengthMm / M, w: o.widthMm / M }));
  const racks = layout.racks.map((r) => ({ x: r.x / M, z: r.y / M, l: r.lengthMm / M, w: r.widthMm / M }));
  return [...walls, ...racks];
}

function hits(x: number, z: number, r: number, c: Collider): boolean {
  return x + r > c.x && x - r < c.x + c.l && z + r > c.z && z - r < c.z + c.w;
}

export function blocked(x: number, z: number, colliders: Collider[], r = PLAYER_RADIUS_M): boolean {
  return colliders.some((c) => hits(x, z, r, c));
}

/** حركة على المحورين كل واحد لوحده عشان الشخصية تنزلق على الحيطة بدل ما تقف */
export function moveWithCollision(
  pos: { x: number; z: number },
  dx: number,
  dz: number,
  colliders: Collider[],
  r = PLAYER_RADIUS_M,
): { x: number; z: number } {
  let { x, z } = pos;
  if (dx && !blocked(x + dx, z, colliders, r)) x += dx;
  if (dz && !blocked(x, z + dz, colliders, r)) z += dz;
  return { x, z };
}

/** أول مكان فاضي: نص أكبر منطقة تخزين، وإلا مسح شبكي لأرضية الدور */
export function findSpawn(layout: WarehouseLayout, colliders: Collider[]): { x: number; z: number; yaw: number } {
  const zones = [...layout.zones].sort((a, b) => b.lengthMm * b.widthMm - a.lengthMm * a.widthMm);
  for (const zn of zones) {
    const x = (zn.x + zn.lengthMm / 2) / M;
    const z = (zn.y + zn.widthMm / 2) / M;
    if (!blocked(x, z, colliders, PLAYER_RADIUS_M + 0.1)) return { x, z, yaw: 0 };
  }
  const L = layout.lengthMm / M;
  const W = layout.widthMm / M;
  for (let z = 0.6; z < W; z += 0.3) {
    for (let x = 0.6; x < L; x += 0.3) {
      if (!blocked(x, z, colliders, PLAYER_RADIUS_M + 0.1)) return { x, z, yaw: 0 };
    }
  }
  return { x: L / 2, z: W / 2, yaw: 0 };
}

/** الباكية اللي الشخصية باصّة عليها (تقاطع شعاع مع صندوق) */
export function aimedBin(
  layout: WarehouseLayout,
  origin: [number, number, number],
  dir: [number, number, number],
  maxDist = 4,
): { bin: Bin; dist: number } | null {
  let best: { bin: Bin; dist: number } | null = null;
  for (const bin of allBins(layout)) {
    const min = [bin.x / M, bin.z / M, bin.y / M];
    const max = [(bin.x + bin.lengthMm) / M, (bin.z + bin.heightMm) / M, (bin.y + bin.widthMm) / M];
    let t0 = 0;
    let t1 = maxDist;
    let ok = true;
    for (let i = 0; i < 3 && ok; i++) {
      if (Math.abs(dir[i]) < 1e-9) {
        if (origin[i] < min[i] || origin[i] > max[i]) ok = false;
        continue;
      }
      let a = (min[i] - origin[i]) / dir[i];
      let b = (max[i] - origin[i]) / dir[i];
      if (a > b) [a, b] = [b, a];
      t0 = Math.max(t0, a);
      t1 = Math.min(t1, b);
      if (t0 > t1) ok = false;
    }
    if (ok && (!best || t0 < best.dist)) best = { bin, dist: t0 };
  }
  return best;
}
