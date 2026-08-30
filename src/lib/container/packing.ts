import type { ContainerType } from "@/lib/container/containerTypesStorage";
import type { FreeSpace, Orientation, PackedBlock, ShipmentLine } from "@/lib/container/engineTypes";
import {
  allowedOrientations,
  applyBoxToFreeSpaces,
  overlapAreaXY,
  spaceVolume,
} from "@/lib/container/geometry";

export type ScoreWeights = {
  volume: number;
  fill: number;
  low: number;
  deep: number;
  heavyLow: number;
  fragileHigh: number;
};

export const DEFAULT_WEIGHTS: ScoreWeights = {
  volume: 3,
  fill: 2,
  low: 1.5,
  deep: 0.6,
  heavyLow: 1.2,
  fragileHigh: 0.8,
};

export type PackOptions = {
  minSupportRatio?: number;
  weights?: ScoreWeights;
  /** عدد المساحات الحرة المفحوصة في كل خطوة */
  spaceBeam?: number;
  maxIterations?: number;
};

export type PackResult = {
  blocks: PackedBlock[];
  freeSpaces: FreeSpace[];
  /** الكميات المتبقية لكل سطر بنفس ترتيب المدخل */
  remaining: number[];
  totalWeightKg: number;
  cargoVolumeMm3: number;
};

/** هل يمكن للصنف المرور من فتحة الباب بأي اتجاه؟ */
export function fitsThroughDoor(line: ShipmentLine, c: ContainerType): boolean {
  return allowedOrientations(line).some((o) => o.w <= c.doorWidthMm && o.h <= c.doorHeightMm);
}

/** هل يمكن للصنف أن يدخل الحاوية أصلاً (أبعاد داخلية)؟ */
export function fitsInsideContainer(line: ShipmentLine, c: ContainerType): boolean {
  return allowedOrientations(line).some(
    (o) => o.l <= c.innerLengthMm && o.w <= c.innerWidthMm && o.h <= c.innerHeightMm
  );
}

type Candidate = {
  lineIndex: number;
  space: FreeSpace;
  orientation: Orientation;
  nx: number;
  ny: number;
  nz: number;
  count: number;
  score: number;
};

/**
 * تحزيم حاوية واحدة.
 * الطريقة: مساحات حرة قصوى + كتل شبكية لنفس المنتج (لا وضع عشوائي).
 * تحترم: الإسناد، قابلية التكديس، الوزن فوق القطعة، أقصى ارتفاع تكديس،
 * الوزن الأقصى للحاوية، الأبعاد الداخلية، والقابل للكسر.
 */
export function packContainer(
  lines: ShipmentLine[],
  demand: number[],
  container: ContainerType,
  opts: PackOptions = {}
): PackResult {
  const minSupport = opts.minSupportRatio ?? 0.72;
  const weights = opts.weights ?? DEFAULT_WEIGHTS;
  const beam = opts.spaceBeam ?? 26;
  const maxIterations = opts.maxIterations ?? 4000;

  const remaining = [...demand];
  const blocks: PackedBlock[] = [];
  let freeSpaces: FreeSpace[] = [
    { x: 0, y: 0, z: 0, l: container.innerLengthMm, w: container.innerWidthMm, h: container.innerHeightMm },
  ];
  let totalWeightKg = 0;
  let cargoVolumeMm3 = 0;

  const containerVolume =
    container.innerLengthMm * container.innerWidthMm * container.innerHeightMm;
  const maxUnitWeight = Math.max(1, ...lines.map((l) => l.weightKg || 1));

  const orientationCache = new Map<number, Orientation[]>();
  const orientationsFor = (i: number) => {
    let o = orientationCache.get(i);
    if (!o) {
      o = allowedOrientations(lines[i]).filter(
        (x) =>
          x.l <= container.innerLengthMm &&
          x.w <= container.innerWidthMm &&
          x.h <= container.innerHeightMm
      );
      orientationCache.set(i, o);
    }
    return o;
  };

  let seq = 0;
  for (let iter = 0; iter < maxIterations; iter++) {
    const payloadLeft = container.maxPayloadKg - totalWeightKg;
    if (payloadLeft <= 0) break;

    const spaces = [...freeSpaces]
      .sort((a, b) => a.z - b.z || a.x - b.x || a.y - b.y || spaceVolume(b) - spaceVolume(a))
      .slice(0, beam);
    if (!spaces.length) break;

    let best: Candidate | null = null;

    for (let i = 0; i < lines.length; i++) {
      const left = remaining[i];
      if (left <= 0) continue;
      const line = lines[i];
      const unitWeight = Math.max(0.001, line.weightKg);
      const weightCap = Math.floor(payloadLeft / unitWeight);
      if (weightCap <= 0) continue;
      const maxByQty = Math.min(left, weightCap);
      if (maxByQty <= 0) continue;

      for (const orientation of orientationsFor(i)) {
        for (const space of spaces) {
          const capX = Math.floor(space.l / orientation.l);
          const capY = Math.floor(space.w / orientation.w);
          let capZ = Math.floor(space.h / orientation.h);
          if (capX <= 0 || capY <= 0 || capZ <= 0) continue;

          // القابل للكسر أو غير القابل للتكديس لا يُكدَّس فوق نفسه
          if (line.fragile || !line.stackable) capZ = 1;
          if (line.maxStackHeightMm && capZ > 1) {
            const allowedLayers = 1 + Math.floor(line.maxStackHeightMm / orientation.h);
            capZ = Math.min(capZ, Math.max(1, allowedLayers));
          }
          if (line.maxWeightAboveKg && capZ > 1) {
            const allowedLayers = 1 + Math.floor(line.maxWeightAboveKg / unitWeight);
            capZ = Math.min(capZ, Math.max(1, allowedLayers));
          }

          const counts = fitGrid(capX, capY, capZ, maxByQty);
          if (!counts) continue;
          const { nx, ny, nz } = counts;
          const count = nx * ny * nz;

          const blockL = nx * orientation.l;
          const blockW = ny * orientation.w;
          const blockH = nz * orientation.h;
          const blockWeight = count * unitWeight;

          const support = checkSupport(
            blocks,
            { x: space.x, y: space.y, z: space.z, l: blockL, w: blockW, h: blockH },
            blockWeight,
            minSupport
          );
          if (!support.ok) continue;

          const placedVolume = count * orientation.l * orientation.w * orientation.h;
          const volScore = placedVolume / containerVolume;
          const fillScore = placedVolume / Math.max(1, spaceVolume(space));
          const lowScore = 1 - space.z / container.innerHeightMm;
          const deepScore = 1 - space.x / container.innerLengthMm;
          const heavyLow = (unitWeight / maxUnitWeight) * lowScore;
          const fragileHigh = line.fragile ? space.z / container.innerHeightMm : 0;

          const score =
            volScore * weights.volume +
            fillScore * weights.fill +
            lowScore * weights.low +
            deepScore * weights.deep +
            heavyLow * weights.heavyLow +
            fragileHigh * weights.fragileHigh;

          if (!best || score > best.score) {
            best = { lineIndex: i, space, orientation, nx, ny, nz, count, score };
          }
        }
      }
    }

    if (!best) break;

    const line = lines[best.lineIndex];
    const o = best.orientation;
    const blockL = best.nx * o.l;
    const blockW = best.ny * o.w;
    const blockH = best.nz * o.h;
    const unitWeight = Math.max(0.001, line.weightKg);
    const blockWeight = best.count * unitWeight;

    const block: PackedBlock = {
      id: `BLK-${blocks.length + 1}-${line.productId}`,
      productId: line.productId,
      sku: line.sku,
      name: line.name,
      color: line.color,
      imageUrl: line.imageUrl,
      orientation: o.code,
      rotation: o.rotation,
      itemL: o.l,
      itemW: o.w,
      itemH: o.h,
      nx: best.nx,
      ny: best.ny,
      nz: best.nz,
      x: best.space.x,
      y: best.space.y,
      z: best.space.z,
      blockL,
      blockW,
      blockH,
      count: best.count,
      unitWeightKg: unitWeight,
      totalWeightKg: blockWeight,
      stackable: line.stackable,
      fragile: line.fragile,
      keepUpright: line.keepUpright,
      maxStackHeightMm: line.maxStackHeightMm,
      maxWeightAboveKg: line.maxWeightAboveKg,
      weightAboveKg: 0,
      sequence: ++seq,
    };

    propagateWeightDown(blocks, block);
    blocks.push(block);
    remaining[best.lineIndex] -= best.count;
    totalWeightKg += blockWeight;
    cargoVolumeMm3 += best.count * o.l * o.w * o.h;

    freeSpaces = applyBoxToFreeSpaces(freeSpaces, {
      x: block.x,
      y: block.y,
      z: block.z,
      l: blockL,
      w: blockW,
      h: blockH,
    });
  }

  return { blocks, freeSpaces, remaining, totalWeightKg, cargoVolumeMm3 };
}

/** يختار شبكة كاملة لا تتجاوز الكمية المتاحة */
function fitGrid(
  capX: number,
  capY: number,
  capZ: number,
  maxCount: number
): { nx: number; ny: number; nz: number } | null {
  if (maxCount <= 0) return null;
  const full = capX * capY * capZ;
  if (full <= maxCount) return { nx: capX, ny: capY, nz: capZ };

  const perLayer = capX * capY;
  const nz = Math.floor(maxCount / perLayer);
  if (nz >= 1) return { nx: capX, ny: capY, nz: Math.min(nz, capZ) };

  const ny = Math.floor(maxCount / capX);
  if (ny >= 1) return { nx: capX, ny: Math.min(ny, capY), nz: 1 };

  const nx = Math.min(capX, maxCount);
  if (nx >= 1) return { nx, ny: 1, nz: 1 };
  return null;
}

type SupportCheck = { ok: boolean; ratio: number; reason?: string };

/** يتحقق من الإسناد وقابلية التكديس والوزن فوق الكتل السفلية */
export function checkSupport(
  blocks: PackedBlock[],
  box: { x: number; y: number; z: number; l: number; w: number; h: number },
  boxWeightKg: number,
  minSupportRatio: number
): SupportCheck {
  if (box.z <= 0) return { ok: true, ratio: 1 };

  const footprintArea = box.l * box.w;
  let supported = 0;

  for (const b of blocks) {
    const top = b.z + b.blockH;
    if (top !== box.z) continue;
    const area = overlapAreaXY(
      { x: box.x, y: box.y, l: box.l, w: box.w },
      { x: b.x, y: b.y, l: b.blockL, w: b.blockW }
    );
    if (area <= 0) continue;
    if (!b.stackable) return { ok: false, ratio: 0, reason: `${b.name} غير قابل للتكديس` };
    if (b.fragile) return { ok: false, ratio: 0, reason: `${b.name} قابل للكسر` };
    supported += area;
  }

  const ratio = supported / footprintArea;
  if (ratio < minSupportRatio) {
    return { ok: false, ratio, reason: "إسناد غير كافٍ" };
  }

  // الوزن الإجمالي فوق كل كتلة في العمود السفلي
  for (const b of blocks) {
    const top = b.z + b.blockH;
    if (top > box.z) continue;
    const area = overlapAreaXY(
      { x: box.x, y: box.y, l: box.l, w: box.w },
      { x: b.x, y: b.y, l: b.blockL, w: b.blockW }
    );
    if (area <= 0) continue;
    const share = (area / footprintArea) * boxWeightKg;
    const perColumnLimit = b.maxWeightAboveKg;
    if (perColumnLimit && b.weightAboveKg + share > perColumnLimit * b.nx * b.ny) {
      return { ok: false, ratio, reason: `تجاوز الوزن المسموح فوق ${b.name}` };
    }
    if (b.maxStackHeightMm) {
      const heightAbove = box.z + box.h - top;
      if (heightAbove > b.maxStackHeightMm) {
        return { ok: false, ratio, reason: `تجاوز ارتفاع التكديس فوق ${b.name}` };
      }
    }
  }

  return { ok: true, ratio };
}

function propagateWeightDown(blocks: PackedBlock[], newBlock: PackedBlock) {
  const footprintArea = newBlock.blockL * newBlock.blockW;
  for (const b of blocks) {
    const top = b.z + b.blockH;
    if (top > newBlock.z) continue;
    const area = overlapAreaXY(
      { x: newBlock.x, y: newBlock.y, l: newBlock.blockL, w: newBlock.blockW },
      { x: b.x, y: b.y, l: b.blockL, w: b.blockW }
    );
    if (area <= 0) continue;
    b.weightAboveKg += (area / footprintArea) * newBlock.totalWeightKg;
  }
}
