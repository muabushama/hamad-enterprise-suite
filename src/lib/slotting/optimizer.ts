import type { WarehouseLayout } from "@/lib/slotting/layoutStorage";
import { allBins, findBin } from "@/lib/slotting/layoutStorage";
import { bestFit } from "@/lib/slotting/fit";
import { scoreBin, type ScoreItem } from "@/lib/slotting/scoring";
import { validatePlacement } from "@/lib/slotting/validation";
import type { PlannedPlacement, SlottingMode, SlottingPlan } from "@/lib/slotting/layoutStorage";

export type Occupancy = {
  usedMm3: Record<string, number>;
  usedKg: Record<string, number>;
};

export function emptyOccupancy(): Occupancy {
  return { usedMm3: {}, usedKg: {} };
}

function cloneOcc(o: Occupancy): Occupancy {
  return { usedMm3: { ...o.usedMm3 }, usedKg: { ...o.usedKg } };
}

export type RankedBin = {
  binId: string;
  code: string;
  score: number;
  reasons: string[];
  orientation: string;
  lengthMm: number;
  widthMm: number;
  heightMm: number;
};

export function rankBinsForItem(layout: WarehouseLayout, item: ScoreItem, occ: Occupancy, mode: SlottingMode, limit = 5): RankedBin[] {
  const ranked: RankedBin[] = [];
  for (const bin of allBins(layout)) {
    const usedMm3 = occ.usedMm3[bin.id] || 0;
    const usedKg = occ.usedKg[bin.id] || 0;
    const fit = bestFit(item, bin, usedMm3);
    if (!fit) continue;
    const check = validatePlacement(layout, item, bin, usedKg, usedMm3);
    if (!check.ok) continue;
    const scored = scoreBin({
      layout,
      item: { ...item, lengthMm: fit.orientation.l, widthMm: fit.orientation.w, heightMm: fit.orientation.h },
      bin,
      usedWeightKg: usedKg,
      usedMm3,
      mode,
    });
    ranked.push({
      binId: bin.id,
      code: bin.code,
      score: scored.total,
      reasons: scored.reasons,
      orientation: fit.orientation.code,
      lengthMm: fit.orientation.l,
      widthMm: fit.orientation.w,
      heightMm: fit.orientation.h,
    });
  }
  ranked.sort((a, b) => b.score - a.score);
  return ranked.slice(0, limit);
}

function greedyPlace(layout: WarehouseLayout, items: ScoreItem[], occ: Occupancy, mode: SlottingMode): PlannedPlacement[] {
  const out: PlannedPlacement[] = [];
  const local = cloneOcc(occ);
  const ordered =
    mode === "picking"
      ? [...items].sort((a, b) => (a.velocity === "A" ? -1 : 1) - (b.velocity === "A" ? -1 : 1) || b.weightKg - a.weightKg)
      : [...items].sort((a, b) => b.weightKg - a.weightKg);
  for (const item of ordered) {
    const top = rankBinsForItem(layout, item, local, mode, 1)[0];
    if (!top) continue;
    out.push({
      productId: item.productId,
      sku: item.sku,
      name: item.name,
      binId: top.binId,
      qty: 1,
      score: top.score,
      reasons: top.reasons,
      orientation: top.orientation,
      lengthMm: top.lengthMm,
      widthMm: top.widthMm,
      heightMm: top.heightMm,
      weightKg: item.weightKg,
    });
    local.usedKg[top.binId] = (local.usedKg[top.binId] || 0) + item.weightKg;
    local.usedMm3[top.binId] = (local.usedMm3[top.binId] || 0) + item.lengthMm * item.widthMm * item.heightMm;
  }
  return out;
}

function localSearch(layout: WarehouseLayout, items: ScoreItem[], placements: PlannedPlacement[], occ: Occupancy, mode: SlottingMode): PlannedPlacement[] {
  let current = placements.map((p) => ({ ...p }));
  const itemById = new Map(items.map((i) => [i.productId, i]));
  for (let i = 0; i < current.length; i++) {
    for (let j = i + 1; j < current.length; j++) {
      const a = current[i];
      const b = current[j];
      const ia = itemById.get(a.productId);
      const ib = itemById.get(b.productId);
      if (!ia || !ib) continue;
      const binA = findBin(layout, a.binId)?.bin;
      const binB = findBin(layout, b.binId)?.bin;
      if (!binA || !binB) continue;
      if (!bestFit(ia, binB, 0) || !bestFit(ib, binA, 0)) continue;
      const sa = scoreBin({ layout, item: ia, bin: binB, usedWeightKg: 0, usedMm3: 0, mode }).total;
      const sb = scoreBin({ layout, item: ib, bin: binA, usedWeightKg: 0, usedMm3: 0, mode }).total;
      if (sa + sb > a.score + b.score) {
        current[i] = { ...a, binId: b.binId, score: sa };
        current[j] = { ...b, binId: a.binId, score: sb };
      }
    }
  }
  return current;
}

function anneal(layout: WarehouseLayout, items: ScoreItem[], seed: PlannedPlacement[], occ: Occupancy, mode: SlottingMode): PlannedPlacement[] {
  let best = seed;
  let bestScore = seed.reduce((s, p) => s + p.score, 0);
  let current = seed;
  let temp = 12;
  for (let step = 0; step < 40; step++) {
    const next = localSearch(layout, items, current, occ, mode);
    const score = next.reduce((s, p) => s + p.score, 0);
    const accept = score >= bestScore || Math.random() < Math.exp((score - bestScore) / temp);
    if (accept) {
      current = next;
      if (score > bestScore) {
        best = next;
        bestScore = score;
      }
    }
    temp *= 0.9;
  }
  return best;
}

export function optimizeSlotting(params: {
  layout: WarehouseLayout;
  items: ScoreItem[];
  occupancy?: Occupancy;
  mode: SlottingMode;
}): SlottingPlan {
  const occ = params.occupancy || emptyOccupancy();
  let placements = greedyPlace(params.layout, params.items, occ, params.mode);
  if (params.mode !== "fast") {
    placements = localSearch(params.layout, params.items, placements, occ, params.mode);
  }
  if (params.mode === "reorg" || params.mode === "balanced") {
    placements = anneal(params.layout, params.items, placements, occ, params.mode);
  }
  const score = placements.length ? placements.reduce((s, p) => s + p.score, 0) / placements.length : 0;
  return {
    id: `SP-${Date.now().toString(36)}`,
    layoutId: params.layout.id,
    mode: params.mode,
    createdAt: new Date().toISOString(),
    status: "draft",
    placements,
    score,
  };
}
