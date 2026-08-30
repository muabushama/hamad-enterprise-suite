import type { ContainerLoad, PackedBlock, PlacedItem } from "@/lib/container/engineTypes";
import { expandBlock } from "@/lib/container/geometry";

/**
 * ترتيب التحميل الفعلي: الأعمق أولاً ثم الأسفل ثم الأعلى.
 * التحميل يبدأ من مقدمة الحاوية (x = 0) لأن الباب في نهاية الطول.
 */
export function assignLoadingSequence(blocks: PackedBlock[]): PackedBlock[] {
  const sorted = [...blocks].sort(
    (a, b) => a.z - b.z || a.x - b.x || a.y - b.y || b.totalWeightKg - a.totalWeightKg
  );
  return sorted.map((b, i) => ({ ...b, sequence: i + 1 }));
}

export type SequenceStep = {
  order: number;
  blockId: string;
  sku: string;
  name: string;
  count: number;
  zone: string;
  position: string;
  weightKg: number;
  orientation: string;
};

/** وصف عربي لموضع الكتلة داخل الحاوية */
export function describeZone(block: PackedBlock, load: ContainerLoad): string {
  const L = load.container.innerLengthMm;
  const W = load.container.innerWidthMm;
  const H = load.container.innerHeightMm;
  const cx = block.x + block.blockL / 2;
  const cy = block.y + block.blockW / 2;

  const depth = cx < L / 3 ? "المقدمة" : cx < (2 * L) / 3 ? "الوسط" : "عند الباب";
  const side = cy < W / 3 ? "يمين" : cy < (2 * W) / 3 ? "المنتصف" : "يسار";
  const level =
    block.z <= 1
      ? "أرضية الحاوية"
      : block.z + block.blockH >= H * 0.75
        ? "المنطقة العلوية"
        : "الطبقة الوسطى";

  return `${level} — ${depth} ${side}`;
}

export function buildLoadingSequence(load: ContainerLoad): SequenceStep[] {
  return load.blocks.map((b) => ({
    order: b.sequence,
    blockId: b.id,
    sku: b.sku,
    name: b.name,
    count: b.count,
    zone: describeZone(b, load),
    position: `X ${Math.round(b.x)} · Y ${Math.round(b.y)} · Z ${Math.round(b.z)} mm`,
    weightKg: b.totalWeightKg,
    orientation: b.orientation,
  }));
}

/** كل القطع المفردة لحاوية — للعرض في 3D والتقارير */
export function expandContainerItems(load: ContainerLoad): PlacedItem[] {
  const out: PlacedItem[] = [];
  for (const b of load.blocks) {
    for (const cell of expandBlock(b)) {
      out.push({
        key: cell.key,
        blockId: b.id,
        productId: b.productId,
        sku: b.sku,
        name: b.name,
        x: cell.x,
        y: cell.y,
        z: cell.z,
        l: b.itemL,
        w: b.itemW,
        h: b.itemH,
        orientation: b.orientation,
        rotation: b.rotation,
        weightKg: b.unitWeightKg,
        color: b.color,
        sequence: b.sequence,
      });
    }
  }
  return out.sort((a, b) => a.sequence - b.sequence || a.z - b.z || a.x - b.x);
}
