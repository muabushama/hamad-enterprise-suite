import { containerCbm, type ContainerType } from "@/lib/container/containerTypesStorage";
import type {
  ContainerLoad,
  InfeasibilityReason,
  OptimizationRequest,
  OptimizationResult,
  OptimizationStrategy,
  PackedBlock,
  ScenarioSummary,
  ShipmentLine,
} from "@/lib/container/engineTypes";
import {
  DEFAULT_WEIGHTS,
  fitsInsideContainer,
  fitsThroughDoor,
  packContainer,
  type ScoreWeights,
} from "@/lib/container/packing";
import { computeWeightDistribution } from "@/lib/container/weight";
import { validateContainerLoad } from "@/lib/container/validation";
import { fmtCbm, fmtKg } from "@/lib/container/units";
import { assignLoadingSequence } from "@/lib/container/sequence";

/** أقصى عدد حاويات يُدرس */
const MAX_CONTAINERS = 24;

type StrategyConfig = {
  attempts: ScoreWeights[];
  allowMixed: boolean;
  spaceBeam: number;
  maxIterations: number;
};

const STRATEGY_CONFIG: Record<OptimizationStrategy, StrategyConfig> = {
  fast: {
    attempts: [DEFAULT_WEIGHTS],
    allowMixed: false,
    spaceBeam: 14,
    maxIterations: 900,
  },
  balanced: {
    attempts: [
      DEFAULT_WEIGHTS,
      { ...DEFAULT_WEIGHTS, volume: 4, fill: 1.2, low: 1.2 },
      { ...DEFAULT_WEIGHTS, fill: 3.2, volume: 2, deep: 1.1 },
      { ...DEFAULT_WEIGHTS, heavyLow: 2.4, low: 2.2 },
    ],
    allowMixed: false,
    spaceBeam: 24,
    maxIterations: 2200,
  },
  accurate: {
    attempts: [
      DEFAULT_WEIGHTS,
      { ...DEFAULT_WEIGHTS, volume: 4.2, fill: 1.1 },
      { ...DEFAULT_WEIGHTS, fill: 3.6, volume: 1.8 },
      { ...DEFAULT_WEIGHTS, heavyLow: 2.6, low: 2.4 },
      { ...DEFAULT_WEIGHTS, deep: 1.6, fill: 2.6 },
      { ...DEFAULT_WEIGHTS, volume: 2.2, fill: 2.2, low: 2.6, heavyLow: 1.8 },
      { ...DEFAULT_WEIGHTS, volume: 5, fill: 0.8, deep: 0.2 },
      { ...DEFAULT_WEIGHTS, fragileHigh: 2.4, low: 1.8 },
    ],
    allowMixed: true,
    spaceBeam: 34,
    maxIterations: 3600,
  },
  deep: {
    attempts: [
      DEFAULT_WEIGHTS,
      { ...DEFAULT_WEIGHTS, volume: 4.2, fill: 1.1 },
      { ...DEFAULT_WEIGHTS, fill: 3.6, volume: 1.8 },
      { ...DEFAULT_WEIGHTS, heavyLow: 2.6, low: 2.4 },
      { ...DEFAULT_WEIGHTS, deep: 1.6, fill: 2.6 },
      { ...DEFAULT_WEIGHTS, volume: 2.2, fill: 2.2, low: 2.6, heavyLow: 1.8 },
      { ...DEFAULT_WEIGHTS, volume: 5, fill: 0.8, deep: 0.2 },
      { ...DEFAULT_WEIGHTS, fragileHigh: 2.4, low: 1.8 },
      { ...DEFAULT_WEIGHTS, volume: 3.4, fill: 2.8, low: 0.8, deep: 1.4 },
      { ...DEFAULT_WEIGHTS, volume: 1.6, fill: 4.2, low: 1.2 },
      { ...DEFAULT_WEIGHTS, heavyLow: 3.2, fragileHigh: 1.6 },
      { ...DEFAULT_WEIGHTS, volume: 3, fill: 3, low: 3, deep: 1, heavyLow: 2, fragileHigh: 1.4 },
    ],
    allowMixed: true,
    spaceBeam: 46,
    maxIterations: 6000,
  },
};

export type LineTotals = {
  pieces: number;
  weightKg: number;
  cbm: number;
};

export function lineTotals(lines: ShipmentLine[]): LineTotals {
  let pieces = 0;
  let weightKg = 0;
  let cbm = 0;
  for (const l of lines) {
    pieces += l.qty;
    weightKg += l.qty * l.weightKg;
    cbm += l.qty * (l.lengthMm / 1000) * (l.widthMm / 1000) * (l.heightMm / 1000);
  }
  return { pieces, weightKg, cbm };
}

/** أقل عدد حاويات نظرياً من الوزن والحجم */
export function theoreticalMinContainers(lines: ShipmentLine[], types: ContainerType[]): number {
  if (!types.length) return 0;
  const totals = lineTotals(lines);
  const best = types.reduce(
    (acc, t) => ({
      payload: Math.max(acc.payload, t.maxPayloadKg),
      cbm: Math.max(acc.cbm, containerCbm(t)),
    }),
    { payload: 0, cbm: 0 }
  );
  const byWeight = best.payload > 0 ? Math.ceil(totals.weightKg / best.payload) : 1;
  const byVolume = best.cbm > 0 ? Math.ceil(totals.cbm / best.cbm) : 1;
  return Math.max(1, byWeight, byVolume);
}

type PackedScenario = {
  containers: ContainerLoad[];
  unloadedQty: number[];
  loadedPieces: number;
  typeIds: string[];
};

/** يحمّل الأصناف في تشكيلة حاويات محددة (First-Fit Decreasing على مستوى الكتل) */
function packIntoSequence(
  lines: ShipmentLine[],
  sequence: ContainerType[],
  weights: ScoreWeights,
  cfg: StrategyConfig,
  minSupportRatio: number
): PackedScenario {
  let remaining = lines.map((l) => l.qty);
  const containers: ContainerLoad[] = [];

  for (let idx = 0; idx < sequence.length; idx++) {
    if (remaining.every((q) => q <= 0)) break;
    const type = sequence[idx];
    const res = packContainer(lines, remaining, type, {
      minSupportRatio,
      weights,
      spaceBeam: cfg.spaceBeam,
      maxIterations: cfg.maxIterations,
    });
    const placed = res.blocks.reduce((s, b) => s + b.count, 0);
    if (placed <= 0) continue;

    remaining = res.remaining;
    containers.push(buildContainerLoad(containers.length + 1, type, res.blocks, res.freeSpaces));
  }

  const loadedPieces = containers.reduce((s, c) => s + c.pieces, 0);
  return {
    containers,
    unloadedQty: remaining,
    loadedPieces,
    typeIds: containers.map((c) => c.containerTypeId),
  };
}

export function buildContainerLoad(
  index: number,
  type: ContainerType,
  blocks: PackedBlock[],
  freeSpaces: ContainerLoad["freeSpaces"]
): ContainerLoad {
  const sequenced = assignLoadingSequence(blocks);
  const totalWeightKg = sequenced.reduce((s, b) => s + b.totalWeightKg, 0);
  const cargoCbm = sequenced.reduce(
    (s, b) => s + b.count * (b.itemL / 1000) * (b.itemW / 1000) * (b.itemH / 1000),
    0
  );
  const capacity = containerCbm(type);
  const pieces = sequenced.reduce((s, b) => s + b.count, 0);
  const products = new Set(sequenced.map((b) => b.productId));
  const weightDistribution = computeWeightDistribution(sequenced, type);
  const validation = validateContainerLoad(sequenced, type);

  return {
    index,
    containerTypeId: type.id,
    containerName: type.name,
    container: type,
    blocks: sequenced,
    freeSpaces,
    totalWeightKg,
    cargoCbm,
    containerCbm: capacity,
    volumeUtilization: capacity > 0 ? (cargoCbm / capacity) * 100 : 0,
    weightUtilization: type.maxPayloadKg > 0 ? (totalWeightKg / type.maxPayloadKg) * 100 : 0,
    pieces,
    productCount: products.size,
    weightDistribution,
    warnings: validation.warnings,
  };
}

/** تشكيلات الحاويات المدروسة لعدد k */
function buildSequences(
  types: ContainerType[],
  k: number,
  allowMixed: boolean,
  forceTypeId?: string
): ContainerType[][] {
  const active = types.filter((t) => t.isActive !== false);
  const pool = forceTypeId ? active.filter((t) => t.id === forceTypeId) : active;
  if (!pool.length) return [];

  const single = pool.map((t) => Array.from({ length: k }, () => t));
  if (!allowMixed || k < 2 || pool.length < 2 || forceTypeId) return single;

  // خلط: (k-1) من نوع + 1 من نوع آخر، بالإضافة لتشكيلات نصف/نصف عند k=2
  const mixed: ContainerType[][] = [];
  for (const main of pool) {
    for (const extra of pool) {
      if (extra.id === main.id) continue;
      mixed.push([...Array.from({ length: k - 1 }, () => main), extra]);
    }
  }
  if (k >= 4) {
    for (const a of pool) {
      for (const b of pool) {
        if (a.id === b.id) continue;
        const half = Math.floor(k / 2);
        mixed.push([
          ...Array.from({ length: half }, () => a),
          ...Array.from({ length: k - half }, () => b),
        ]);
      }
    }
  }
  return [...single, ...mixed];
}

function scenarioScore(s: ScenarioSummary): number {
  // ترتيب الأهداف: أقل عدد → أعلى استغلال حجم → أفضل استغلال وزن → أقل فراغ
  return (
    -s.containerCount * 1_000_000 +
    s.volumeUtilization * 1000 +
    s.weightUtilization * 200 -
    s.unusedCbm * 3
  );
}

function summarize(
  label: string,
  scenario: PackedScenario,
  lines: ShipmentLine[]
): ScenarioSummary {
  const totalCargoCbm = scenario.containers.reduce((s, c) => s + c.cargoCbm, 0);
  const totalCapacity = scenario.containers.reduce((s, c) => s + c.containerCbm, 0);
  const totalWeight = scenario.containers.reduce((s, c) => s + c.totalWeightKg, 0);
  const totalPayload = scenario.containers.reduce((s, c) => s + c.container.maxPayloadKg, 0);
  const allLoaded = scenario.unloadedQty.every((q) => q <= 0);
  const summary: ScenarioSummary = {
    label,
    containerCount: scenario.containers.length,
    typeIds: scenario.typeIds,
    volumeUtilization: totalCapacity > 0 ? (totalCargoCbm / totalCapacity) * 100 : 0,
    weightUtilization: totalPayload > 0 ? (totalWeight / totalPayload) * 100 : 0,
    unusedCbm: Math.max(0, totalCapacity - totalCargoCbm),
    loadedPieces: scenario.loadedPieces,
    feasible: allLoaded,
    score: 0,
  };
  if (!allLoaded) {
    const leftPieces = scenario.unloadedQty.reduce((s, q) => s + Math.max(0, q), 0);
    const names = scenario.unloadedQty
      .map((q, i) => (q > 0 ? lines[i].sku : null))
      .filter(Boolean)
      .slice(0, 4) as string[];
    summary.reason = `تبقّى ${leftPieces} قطعة بدون تحميل${names.length ? ` (${names.join(", ")})` : ""}`;
  }
  summary.score = scenarioScore(summary);
  return summary;
}

/** سبب حقيقي مُقاس لتعذر عدد حاويات معين */
export function explainInfeasibility(
  lines: ShipmentLine[],
  sequence: ContainerType[],
  leftover: number[]
): InfeasibilityReason {
  const totals = lineTotals(lines);
  const payload = sequence.reduce((s, t) => s + t.maxPayloadKg, 0);
  const capacity = sequence.reduce((s, t) => s + containerCbm(t), 0);

  if (totals.weightKg > payload) {
    const excess = totals.weightKg - payload;
    return {
      kind: "weight",
      message: `لا يمكن تحميل الشحنة في ${sequence.length} حاوية بسبب تجاوز الوزن الإجمالي بـ ${fmtKg(excess)}.`,
      excessKg: excess,
    };
  }

  if (totals.cbm > capacity) {
    const excess = totals.cbm - capacity;
    return {
      kind: "volume",
      message: `لا يمكن تحميل الشحنة في ${sequence.length} حاوية بسبب تجاوز الحجم بـ ${fmtCbm(excess)}.`,
      excessCbm: excess,
    };
  }

  const blockingSkus = leftover
    .map((q, i) => (q > 0 ? lines[i] : null))
    .filter(Boolean)
    .sort(
      (a, b) =>
        (b as ShipmentLine).lengthMm * (b as ShipmentLine).widthMm * (b as ShipmentLine).heightMm -
        (a as ShipmentLine).lengthMm * (a as ShipmentLine).widthMm * (a as ShipmentLine).heightMm
    )
    .slice(0, 5)
    .map((l) => (l as ShipmentLine).sku);

  return {
    kind: "geometry",
    message: `الحجم يسمح بـ ${sequence.length} حاوية، ولكن أبعاد بعض الأصناف تمنع التوزيع الهندسي${
      blockingSkus.length ? ` (${blockingSkus.join(", ")})` : ""
    }.`,
    blockingSkus,
  };
}

/** المحرك الرئيسي: يوزّع الشحنة على أقل عدد حاويات ممكن */
export function optimizeShipment(req: OptimizationRequest): OptimizationResult {
  const started = Date.now();
  const cfg = STRATEGY_CONFIG[req.strategy] ?? STRATEGY_CONFIG.balanced;
  const allowMixed = req.allowMixedTypes ?? cfg.allowMixed;
  const minSupportRatio = req.minSupportRatio ?? 0.72;

  const activeTypes = req.containerTypes.filter((t) => t.isActive !== false);
  const lines = req.lines.filter((l) => l.qty > 0);
  const totals = lineTotals(lines);

  const scenarios: ScenarioSummary[] = [];
  const unloaded: OptimizationResult["unloaded"] = [];

  if (!lines.length || !activeTypes.length) {
    return {
      containers: [],
      unloaded: [],
      totalPieces: 0,
      loadedPieces: 0,
      totalWeightKg: 0,
      totalCbm: 0,
      volumeUtilization: 0,
      weightUtilization: 0,
      strategy: req.strategy,
      elapsedMs: Date.now() - started,
      scenarios,
      theoreticalMin: 0,
    };
  }

  // أصناف لا تدخل أي حاوية أصلاً
  const oversize: ShipmentLine[] = [];
  const loadable: ShipmentLine[] = [];
  for (const l of lines) {
    const anyFit = activeTypes.some((t) => fitsInsideContainer(l, t));
    const anyDoor = activeTypes.some((t) => fitsThroughDoor(l, t));
    if (!anyFit) {
      oversize.push(l);
      unloaded.push({ sku: l.sku, name: l.name, qty: l.qty, reason: "أبعاد الصنف أكبر من الأبعاد الداخلية لكل الحاويات" });
    } else if (!anyDoor) {
      oversize.push(l);
      unloaded.push({ sku: l.sku, name: l.name, qty: l.qty, reason: "الصنف لا يمر من فتحة باب أي حاوية" });
    } else {
      loadable.push(l);
    }
  }

  if (!loadable.length) {
    return {
      containers: [],
      unloaded,
      totalPieces: totals.pieces,
      loadedPieces: 0,
      totalWeightKg: totals.weightKg,
      totalCbm: totals.cbm,
      volumeUtilization: 0,
      weightUtilization: 0,
      strategy: req.strategy,
      elapsedMs: Date.now() - started,
      scenarios,
      theoreticalMin: 0,
      reductionReason: {
        kind: "oversize",
        message: "كل الأصناف تتجاوز أبعاد الحاويات المتاحة — راجع أبعاد المنتجات.",
        blockingSkus: oversize.map((l) => l.sku),
      },
    };
  }

  const minK = req.targetContainers
    ? req.targetContainers
    : theoreticalMinContainers(loadable, activeTypes);
  const maxK = req.targetContainers ? req.targetContainers : MAX_CONTAINERS;

  let bestScenario: PackedScenario | null = null;
  let bestSummary: ScenarioSummary | null = null;
  let firstFailure: { sequence: ContainerType[]; leftover: number[] } | null = null;

  for (let k = Math.max(1, minK); k <= maxK; k++) {
    const sequences = buildSequences(activeTypes, k, allowMixed, req.forceContainerTypeId);
    let feasibleAtK = false;

    for (const sequence of sequences) {
      for (const weights of cfg.attempts) {
        const scenario = packIntoSequence(loadable, sequence, weights, cfg, minSupportRatio);
        const label = sequenceLabel(sequence);
        const summary = summarize(label, scenario, loadable);
        scenarios.push(summary);

        if (!summary.feasible) {
          if (!firstFailure) firstFailure = { sequence, leftover: scenario.unloadedQty };
          continue;
        }
        feasibleAtK = true;
        if (!bestSummary || summary.score > bestSummary.score) {
          bestSummary = summary;
          bestScenario = scenario;
        }
      }
      if (feasibleAtK && req.strategy === "fast") break;
    }

    if (feasibleAtK) break;
  }

  // لم ينجح أي سيناريو — نحمّل أكبر قدر ممكن ونشرح السبب بأرقام حقيقية
  let forcedTargetReason: InfeasibilityReason | undefined;
  if (!bestScenario) {
    const fallbackType =
      activeTypes.find((t) => t.id === req.forceContainerTypeId) ??
      [...activeTypes].sort((a, b) => containerCbm(b) - containerCbm(a))[0];
    // عند طلب عدد محدد نلتزم به بدل توسيع العدد
    const slots = req.targetContainers ?? MAX_CONTAINERS;
    const sequence = Array.from({ length: slots }, () => fallbackType);
    const scenario = packIntoSequence(loadable, sequence, cfg.attempts[0], cfg, minSupportRatio);
    bestScenario = scenario;
    bestSummary = summarize(sequenceLabel(sequence), scenario, loadable);
    const failure = firstFailure ?? { sequence, leftover: scenario.unloadedQty };
    forcedTargetReason = explainInfeasibility(loadable, failure.sequence, failure.leftover);
  }

  for (let i = 0; i < bestScenario.unloadedQty.length; i++) {
    const left = bestScenario.unloadedQty[i];
    if (left > 0) {
      unloaded.push({
        sku: loadable[i].sku,
        name: loadable[i].name,
        qty: left,
        reason: "لم تتوفر مساحة صالحة هندسياً بعد استنفاد الحاويات المدروسة",
      });
    }
  }

  const containers = bestScenario.containers;
  const totalCargoCbm = containers.reduce((s, c) => s + c.cargoCbm, 0);
  const totalCapacity = containers.reduce((s, c) => s + c.containerCbm, 0);
  const totalWeight = containers.reduce((s, c) => s + c.totalWeightKg, 0);
  const totalPayload = containers.reduce((s, c) => s + c.container.maxPayloadKg, 0);

  // هل كان يمكن استخدام عدد أقل؟
  let reductionReason: InfeasibilityReason | undefined = forcedTargetReason;
  if (!reductionReason && containers.length > 1) {
    const target = containers.length - 1;
    const trySequences = buildSequences(activeTypes, target, allowMixed, req.forceContainerTypeId);
    let possible = false;
    let lastLeftover: { sequence: ContainerType[]; leftover: number[] } | null = null;
    for (const sequence of trySequences) {
      for (const weights of cfg.attempts) {
        const scenario = packIntoSequence(loadable, sequence, weights, cfg, minSupportRatio);
        if (scenario.unloadedQty.every((q) => q <= 0)) {
          possible = true;
          break;
        }
        lastLeftover = { sequence, leftover: scenario.unloadedQty };
      }
      if (possible) break;
    }
    if (!possible && lastLeftover) {
      reductionReason = explainInfeasibility(loadable, lastLeftover.sequence, lastLeftover.leftover);
    }
  }

  return {
    containers,
    unloaded,
    totalPieces: totals.pieces,
    loadedPieces: containers.reduce((s, c) => s + c.pieces, 0),
    totalWeightKg: totalWeight,
    totalCbm: totalCargoCbm,
    volumeUtilization: totalCapacity > 0 ? (totalCargoCbm / totalCapacity) * 100 : 0,
    weightUtilization: totalPayload > 0 ? (totalWeight / totalPayload) * 100 : 0,
    strategy: req.strategy,
    elapsedMs: Date.now() - started,
    scenarios: dedupeScenarios(scenarios),
    reductionReason,
    theoreticalMin: theoreticalMinContainers(loadable, activeTypes),
  };
}

function sequenceLabel(sequence: ContainerType[]): string {
  const counts = new Map<string, number>();
  for (const t of sequence) counts.set(t.name, (counts.get(t.name) || 0) + 1);
  return [...counts.entries()].map(([name, n]) => `${n} × ${name}`).join(" + ");
}

function dedupeScenarios(rows: ScenarioSummary[]): ScenarioSummary[] {
  const best = new Map<string, ScenarioSummary>();
  for (const r of rows) {
    const key = `${r.label}|${r.containerCount}`;
    const prev = best.get(key);
    if (!prev || r.score > prev.score) best.set(key, r);
  }
  return [...best.values()].sort((a, b) => b.score - a.score).slice(0, 24);
}

/** مقارنة أنواع الحاويات للشحنة الحالية */
export function compareContainerTypes(
  lines: ShipmentLine[],
  types: ContainerType[],
  strategy: OptimizationStrategy = "balanced"
): Array<{
  type: ContainerType;
  containersNeeded: number;
  volumeUtilization: number;
  weightUtilization: number;
  unusedCbm: number;
  feasible: boolean;
  note?: string;
}> {
  const cfg = STRATEGY_CONFIG[strategy] ?? STRATEGY_CONFIG.balanced;
  const out: ReturnType<typeof compareContainerTypes> = [];

  for (const type of types.filter((t) => t.isActive !== false)) {
    const usable = lines.filter((l) => fitsInsideContainer(l, type) && fitsThroughDoor(l, type));
    if (!usable.length) {
      out.push({
        type,
        containersNeeded: 0,
        volumeUtilization: 0,
        weightUtilization: 0,
        unusedCbm: containerCbm(type),
        feasible: false,
        note: "لا يمكن تحميل أي صنف في هذا النوع",
      });
      continue;
    }
    const scenario = packIntoSequence(
      usable,
      Array.from({ length: MAX_CONTAINERS }, () => type),
      cfg.attempts[0],
      cfg,
      0.72
    );
    const cargo = scenario.containers.reduce((s, c) => s + c.cargoCbm, 0);
    const capacity = scenario.containers.reduce((s, c) => s + c.containerCbm, 0);
    const weight = scenario.containers.reduce((s, c) => s + c.totalWeightKg, 0);
    const payload = scenario.containers.reduce((s, c) => s + c.container.maxPayloadKg, 0);
    const allLoaded = scenario.unloadedQty.every((q) => q <= 0) && usable.length === lines.length;

    out.push({
      type,
      containersNeeded: scenario.containers.length,
      volumeUtilization: capacity > 0 ? (cargo / capacity) * 100 : 0,
      weightUtilization: payload > 0 ? (weight / payload) * 100 : 0,
      unusedCbm: Math.max(0, capacity - cargo),
      feasible: allLoaded,
      note:
        usable.length !== lines.length
          ? `${lines.length - usable.length} صنف لا يناسب هذا النوع`
          : undefined,
    });
  }

  return out.sort(
    (a, b) =>
      Number(b.feasible) - Number(a.feasible) ||
      a.containersNeeded - b.containersNeeded ||
      b.volumeUtilization - a.volumeUtilization
  );
}
