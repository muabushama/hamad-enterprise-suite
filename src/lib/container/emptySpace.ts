import type { ContainerType } from "@/lib/container/containerTypesStorage";
import type { ContainerLoad, FreeSpace, PackedBlock, ShipmentLine } from "@/lib/container/engineTypes";
import {
  allowedOrientations,
  applyBoxToFreeSpaces,
  overlapAreaXY,
  pruneFreeSpaces,
  spaceVolume,
} from "@/lib/container/geometry";

/** يستخرج المساحات الحرة القصوى من كتل موضوعة يدوياً */
export function computeFreeSpaces(container: ContainerType, blocks: PackedBlock[]): FreeSpace[] {
  let spaces: FreeSpace[] = [
    {
      x: 0,
      y: 0,
      z: 0,
      l: container.innerLengthMm,
      w: container.innerWidthMm,
      h: container.innerHeightMm,
    },
  ];
  for (const b of blocks) {
    spaces = applyBoxToFreeSpaces(spaces, {
      x: b.x,
      y: b.y,
      z: b.z,
      l: b.blockL,
      w: b.blockW,
      h: b.blockH,
    });
  }
  return pruneFreeSpaces(spaces);
}

export type EmptySpaceClass = "large" | "medium" | "small" | "unusable";

export type AnalyzedSpace = FreeSpace & {
  id: string;
  cbm: number;
  /** نسبة من حجم الحاوية */
  sharePct: number;
  klass: EmptySpaceClass;
  label: string;
  /** هل المساحة مسنودة من الأسفل (يمكن الوضع فيها فعلياً) */
  supported: boolean;
  supportRatio: number;
};

const CLASS_LABEL: Record<EmptySpaceClass, string> = {
  large: "فراغ كبير قابل للاستغلال",
  medium: "فراغ متوسط",
  small: "فراغ صغير",
  unusable: "فراغ لا يمكن استغلاله",
};

/** تحليل الفراغات الفعلية داخل الحاوية (مش مجرد فرق CBM) */
export function analyzeEmptySpaces(load: ContainerLoad): {
  spaces: AnalyzedSpace[];
  totalEmptyCbm: number;
  usableEmptyCbm: number;
  unusableEmptyCbm: number;
} {
  const containerVol =
    load.container.innerLengthMm * load.container.innerWidthMm * load.container.innerHeightMm;

  const spaces: AnalyzedSpace[] = load.freeSpaces
    .map((s, i) => {
      const vol = spaceVolume(s);
      const cbm = vol / 1_000_000_000;
      const sharePct = containerVol > 0 ? (vol / containerVol) * 100 : 0;
      const minEdge = Math.min(s.l, s.w, s.h);

      const support = spaceSupportRatio(s, load);
      let klass: EmptySpaceClass;
      if (minEdge < 120 || cbm < 0.02) klass = "unusable";
      else if (sharePct >= 6) klass = "large";
      else if (sharePct >= 1.6) klass = "medium";
      else klass = "small";

      if (!support.supported && klass !== "unusable") klass = "unusable";

      return {
        ...s,
        id: `SPC-${i + 1}`,
        cbm,
        sharePct,
        klass,
        label: CLASS_LABEL[klass],
        supported: support.supported,
        supportRatio: support.ratio,
      };
    })
    .sort((a, b) => b.cbm - a.cbm);

  const totalEmptyCbm = spaces.reduce((s, x) => s + x.cbm, 0);
  const unusableEmptyCbm = spaces.filter((s) => s.klass === "unusable").reduce((s, x) => s + x.cbm, 0);

  return {
    spaces,
    totalEmptyCbm,
    usableEmptyCbm: Math.max(0, totalEmptyCbm - unusableEmptyCbm),
    unusableEmptyCbm,
  };
}

function spaceSupportRatio(s: FreeSpace, load: ContainerLoad): { supported: boolean; ratio: number } {
  if (s.z <= 1) return { supported: true, ratio: 1 };
  const footprint = s.l * s.w;
  let supported = 0;
  for (const b of load.blocks) {
    if (b.z + b.blockH !== s.z) continue;
    if (!b.stackable || b.fragile) continue;
    supported += overlapAreaXY({ x: s.x, y: s.y, l: s.l, w: s.w }, { x: b.x, y: b.y, l: b.blockL, w: b.blockW });
  }
  const ratio = supported / footprint;
  return { supported: ratio >= 0.7, ratio };
}

export type SpaceFitSuggestion = {
  line: ShipmentLine;
  orientation: string;
  itemL: number;
  itemW: number;
  itemH: number;
  nx: number;
  ny: number;
  nz: number;
  count: number;
  totalWeightKg: number;
  addedCbm: number;
  /** نسبة امتلاء الفراغ بعد الإضافة */
  spaceFillPct: number;
  /** الزيادة في استغلال الحاوية */
  utilizationGainPct: number;
  fitsThroughDoor: boolean;
  note?: string;
};

/**
 * يبحث في المنتجات المتاحة عن أفضل ما يناسب فراغاً محدداً.
 * يحترم الوزن المتبقي والتكديس والاتجاهات المسموحة.
 */
export function findProductsForSpace(params: {
  space: FreeSpace;
  candidates: ShipmentLine[];
  container: ContainerType;
  /** الوزن المحمّل حالياً في الحاوية */
  currentWeightKg: number;
  /** حجم البضاعة الحالي بالمتر المكعب */
  currentCargoCbm?: number;
  /** هل الفراغ مسنود من أسفل */
  supported?: boolean;
  limit?: number;
}): SpaceFitSuggestion[] {
  const { space, candidates, container } = params;
  const payloadLeft = Math.max(0, container.maxPayloadKg - params.currentWeightKg);
  const containerCapacityMm3 =
    container.innerLengthMm * container.innerWidthMm * container.innerHeightMm;
  const supported = params.supported ?? space.z <= 1;

  const results: SpaceFitSuggestion[] = [];

  for (const line of candidates) {
    if (line.qty <= 0) continue;
    if (!supported && space.z > 1) continue;

    let best: SpaceFitSuggestion | null = null;

    for (const o of allowedOrientations(line)) {
      const capX = Math.floor(space.l / o.l);
      const capY = Math.floor(space.w / o.w);
      let capZ = Math.floor(space.h / o.h);
      if (capX <= 0 || capY <= 0 || capZ <= 0) continue;
      if (line.fragile || !line.stackable) capZ = 1;
      if (line.maxStackHeightMm && capZ > 1) {
        capZ = Math.min(capZ, Math.max(1, 1 + Math.floor(line.maxStackHeightMm / o.h)));
      }
      if (line.maxWeightAboveKg && capZ > 1) {
        capZ = Math.min(
          capZ,
          Math.max(1, 1 + Math.floor(line.maxWeightAboveKg / Math.max(0.001, line.weightKg)))
        );
      }

      const unitWeight = Math.max(0.001, line.weightKg);
      const weightCap = Math.floor(payloadLeft / unitWeight);
      const count = Math.min(capX * capY * capZ, line.qty, weightCap);
      if (count <= 0) continue;

      const itemVol = o.l * o.w * o.h;
      const addedVol = count * itemVol;
      const suggestion: SpaceFitSuggestion = {
        line,
        orientation: o.code,
        itemL: o.l,
        itemW: o.w,
        itemH: o.h,
        nx: Math.min(capX, count),
        ny: capY,
        nz: capZ,
        count,
        totalWeightKg: count * unitWeight,
        addedCbm: addedVol / 1_000_000_000,
        spaceFillPct: (addedVol / Math.max(1, spaceVolume(space))) * 100,
        utilizationGainPct: (addedVol / Math.max(1, containerCapacityMm3)) * 100,
        fitsThroughDoor: o.w <= container.doorWidthMm && o.h <= container.doorHeightMm,
      };
      if (count < line.qty) {
        suggestion.note = `الكمية المتاحة في هذا الفراغ ${count} من ${line.qty}`;
      }
      if (!best || suggestion.spaceFillPct > best.spaceFillPct) best = suggestion;
    }

    if (best) results.push(best);
  }

  return results
    .sort((a, b) => b.spaceFillPct - a.spaceFillPct || b.count - a.count)
    .slice(0, params.limit ?? 8);
}

export type PositionSuggestion = {
  space: AnalyzedSpace;
  orientation: string;
  x: number;
  y: number;
  z: number;
  itemL: number;
  itemW: number;
  itemH: number;
  efficiencyPct: number;
  note: string;
};

/** أفضل أماكن مقترحة لصنف واحد داخل حاوية */
export function suggestPositions(params: {
  line: ShipmentLine;
  load: ContainerLoad;
  limit?: number;
}): PositionSuggestion[] {
  const { line, load } = params;
  const analysis = analyzeEmptySpaces(load);
  const containerVol =
    load.container.innerLengthMm * load.container.innerWidthMm * load.container.innerHeightMm;
  const out: PositionSuggestion[] = [];

  for (const space of analysis.spaces) {
    if (space.klass === "unusable") continue;
    for (const o of allowedOrientations(line)) {
      if (o.l > space.l || o.w > space.w || o.h > space.h) continue;

      const itemVol = o.l * o.w * o.h;
      const fill = itemVol / Math.max(1, spaceVolume(space));
      const lowBonus = 1 - space.z / load.container.innerHeightMm;
      const doorOk = o.w <= load.container.doorWidthMm && o.h <= load.container.doorHeightMm;
      const heavyLow = line.weightKg > 25 ? lowBonus : 0.5;
      const fragileHigh = line.fragile ? space.z / load.container.innerHeightMm : 0.5;

      const efficiency =
        (fill * 0.45 + lowBonus * 0.2 + heavyLow * 0.15 + fragileHigh * 0.1 + (doorOk ? 0.1 : 0)) * 100;

      out.push({
        space,
        orientation: o.code,
        x: space.x,
        y: space.y,
        z: space.z,
        itemL: o.l,
        itemW: o.w,
        itemH: o.h,
        efficiencyPct: Math.min(99, Math.round(efficiency)),
        note: `${space.label} — إسناد ${(space.supportRatio * 100).toFixed(0)}%${doorOk ? "" : " · يحتاج تدوير عند الباب"}`,
      });
    }
  }

  const seen = new Set<string>();
  return out
    .sort((a, b) => b.efficiencyPct - a.efficiencyPct)
    .filter((s) => {
      const key = `${s.x}-${s.y}-${s.z}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, params.limit ?? 3)
    .map((s, i) => ({ ...s, note: `المكان ${i + 1}: ${s.note}` }));
}

/** الحجم غير المستغل في كل الحاويات */
export function totalUnusedCbm(loads: ContainerLoad[]): number {
  return loads.reduce((s, c) => s + Math.max(0, c.containerCbm - c.cargoCbm), 0);
}
