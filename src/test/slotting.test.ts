import { describe, expect, it } from "vitest";
import { emptyLayout, generateRacks, allBins } from "@/lib/slotting/layoutStorage";
import { bestFit } from "@/lib/slotting/fit";
import { optimizeSlotting } from "@/lib/slotting/optimizer";
import { validatePlacement, validatePlan } from "@/lib/slotting/validation";
import { calculatePickPath } from "@/lib/slotting/pickPath";
import type { ScoreItem } from "@/lib/slotting/scoring";
import { SLOTTING_TRIAL_SIZES, applyTrialSizeToItem } from "@/lib/slotting/trialSizes";
import { describeBinLocation } from "@/lib/slotting/locationLabels";

function sampleLayout() {
  const base = emptyLayout("WH-1", "مخزن اختبار");
  return generateRacks({
    layout: { ...base, lengthMm: 20000, widthMm: 12000, heightMm: 5000, aisleMinMm: 1200 },
    rows: 2,
    racksPerRow: 3,
    levels: 3,
    binsPerLevel: 3,
    rackL: 2400,
    rackW: 800,
    rackGap: 1500,
    levelH: 1400,
  });
}

const item = (id: string, w = 10): ScoreItem => ({
  productId: id,
  sku: id,
  name: id,
  lengthMm: 400,
  widthMm: 300,
  heightMm: 200,
  weightKg: w,
  velocity: "A",
});

describe("warehouse slotting engine", () => {
  it("fits a box into a larger bin using real dimensions", () => {
    const layout = sampleLayout();
    const bin = allBins(layout)[0];
    const fit = bestFit({ lengthMm: 400, widthMm: 300, heightMm: 200 }, bin, 0);
    expect(fit?.fits).toBe(true);
    const tooBig = bestFit({ lengthMm: 99999, widthMm: 99999, heightMm: 99999 }, bin, 0);
    expect(tooBig).toBeNull();
  });

  it("optimizes placements without random bins", () => {
    const layout = sampleLayout();
    const items = [item("P1", 40), item("P2", 8), item("P3", 12)];
    const plan = optimizeSlotting({ layout, items, mode: "balanced" });
    expect(plan.placements.length).toBeGreaterThan(0);
    expect(plan.placements.every((p) => allBins(layout).some((b) => b.id === p.binId))).toBe(true);
    const byProduct = Object.fromEntries(plan.placements.map((p) => [p.productId, p.binId]));
    const v = validatePlan(layout, items, byProduct);
    expect(v.ok).toBe(true);
  });

  it("rejects overweight placement", () => {
    const layout = sampleLayout();
    const bin = allBins(layout)[0];
    const heavy = item("H", 9999);
    const r = validatePlacement(layout, heavy, bin, 0, 0);
    expect(r.ok).toBe(false);
  });

  it("computes a pick path distance", () => {
    const layout = sampleLayout();
    const bins = allBins(layout);
    const path = calculatePickPath(layout, bins[0].id, bins[bins.length - 1].id);
    expect(path.distanceMm).toBeGreaterThan(0);
  });

  it("applies trial sizes onto real products without changing identity", () => {
    const layout = sampleLayout();
    const large = SLOTTING_TRIAL_SIZES.find((s) => s.id === "large");
    expect(large).toBeTruthy();
    const sized = applyTrialSizeToItem(item("PROD-9", 1), large!);
    expect(sized.productId).toBe("PROD-9");
    expect(sized.lengthMm).toBe(large!.lengthMm);
    expect(sized.weightKg).toBe(large!.weightKg);
    const plan = optimizeSlotting({ layout, items: [sized], mode: "balanced" });
    expect(plan.placements.length).toBe(1);
    expect(plan.placements[0].productId).toBe("PROD-9");
  });

  it("labels rack, level, bay and side for a user-readable location", () => {
    const layout = sampleLayout();
    const bin = allBins(layout)[0];
    const d = describeBinLocation(layout, bin.id);
    expect(d).toBeTruthy();
    expect(d!.rackCode).toMatch(/^A\d+/);
    expect(d!.levelLetter).toMatch(/^[A-Z]$/);
    expect(d!.bayIndex).toBeGreaterThan(0);
    expect(["أمامي", "خلفي"]).toContain(d!.side);
  });
});
