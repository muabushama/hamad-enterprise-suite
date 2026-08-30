import type { ContainerType } from "@/lib/container/containerTypesStorage";
import type { PackedBlock, WeightDistribution } from "@/lib/container/engineTypes";

/**
 * توزيع الوزن ومركز الثقل.
 * محور x = طول الحاوية (0 = المقدمة، الطول = الباب)، y = العرض، z = الارتفاع.
 */
export function computeWeightDistribution(
  blocks: PackedBlock[],
  container: ContainerType
): WeightDistribution {
  const L = container.innerLengthMm;
  const W = container.innerWidthMm;

  let total = 0;
  let mx = 0;
  let my = 0;
  let mz = 0;
  let frontKg = 0;
  let middleKg = 0;
  let rearKg = 0;
  let leftKg = 0;
  let rightKg = 0;

  for (const b of blocks) {
    const cx = b.x + b.blockL / 2;
    const cy = b.y + b.blockW / 2;
    const cz = b.z + b.blockH / 2;
    const wKg = b.totalWeightKg;
    total += wKg;
    mx += cx * wKg;
    my += cy * wKg;
    mz += cz * wKg;

    if (cx < L / 3) frontKg += wKg;
    else if (cx < (2 * L) / 3) middleKg += wKg;
    else rearKg += wKg;

    if (cy < W / 2) rightKg += wKg;
    else leftKg += wKg;
  }

  const cog =
    total > 0
      ? { x: mx / total, y: my / total, z: mz / total }
      : { x: L / 2, y: W / 2, z: 0 };

  const lengthwiseOffsetPct = total > 0 ? ((cog.x - L / 2) / (L / 2)) * 100 : 0;
  const widthwiseOffsetPct = total > 0 ? ((cog.y - W / 2) / (W / 2)) * 100 : 0;

  const absLen = Math.abs(lengthwiseOffsetPct);
  const absWid = Math.abs(widthwiseOffsetPct);

  let status: WeightDistribution["status"] = "balanced";
  let message = "توزيع الوزن متوازن ومركز الثقل قريب من المنتصف.";

  if (absLen > 20 || absWid > 12) {
    status = "bad";
    message = `توزيع غير مناسب: انحراف مركز الثقل ${absLen.toFixed(1)}% طولياً و ${absWid.toFixed(1)}% عرضياً.`;
  } else if (absLen > 10 || absWid > 6) {
    status = "review";
    message = `يحتاج مراجعة: انحراف مركز الثقل ${absLen.toFixed(1)}% طولياً و ${absWid.toFixed(1)}% عرضياً.`;
  }

  return {
    frontKg,
    middleKg,
    rearKg,
    leftKg,
    rightKg,
    cog,
    lengthwiseOffsetPct,
    widthwiseOffsetPct,
    status,
    message,
  };
}

/** حرارة الوزن على شبكة طولية للعرض في 3D */
export function weightHeatmap(
  blocks: PackedBlock[],
  container: ContainerType,
  segments = 12
): Array<{ from: number; to: number; kg: number; ratio: number }> {
  const L = container.innerLengthMm;
  const step = L / segments;
  const cells = Array.from({ length: segments }, (_, i) => ({
    from: i * step,
    to: (i + 1) * step,
    kg: 0,
    ratio: 0,
  }));

  for (const b of blocks) {
    const start = b.x;
    const end = b.x + b.blockL;
    const span = Math.max(1, end - start);
    for (const cell of cells) {
      const overlap = Math.min(end, cell.to) - Math.max(start, cell.from);
      if (overlap <= 0) continue;
      cell.kg += (overlap / span) * b.totalWeightKg;
    }
  }

  const max = Math.max(1, ...cells.map((c) => c.kg));
  for (const cell of cells) cell.ratio = cell.kg / max;
  return cells;
}
