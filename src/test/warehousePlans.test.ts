import { describe, expect, it } from "vitest";
import { WAREHOUSE_PLANS, buildPlanLayouts, guessPlanForWarehouse, guessWarehouseForPlan, planById, planSummary } from "@/lib/slotting/warehousePlans";
import { layoutsByWarehouse, saveLayouts } from "@/lib/slotting/layoutStorage";
import { allBins } from "@/lib/slotting/layoutStorage";
import { aimedBin, blocked, buildColliders, findSpawn, moveWithCollision } from "@/lib/slotting/walkPhysics";

describe("warehouse plans from drawings", () => {
  it("has the four warehouses with their floors", () => {
    expect(WAREHOUSE_PLANS.map((p) => p.id)).toEqual(["shop", "diab", "fara", "sersawya"]);
    expect(planById("shop")!.floors).toHaveLength(1);
    expect(planById("diab")!.floors).toHaveLength(3);
    expect(planById("fara")!.floors).toHaveLength(1);
    expect(planById("sersawya")!.floors.map((f) => f.name)).toEqual(["بدروم", "أرضي", "أول", "متكرر"]);
  });

  it("keeps real dimensions from the drawings", () => {
    const diab = planById("diab")!.floors[0];
    expect(diab.widthMm).toBeGreaterThan(7500);
    expect(diab.widthMm).toBeLessThan(8600);
    const room1 = diab.rooms.find((r) => r.id === "G-1")!;
    expect(Math.abs(room1.lengthMm - 3630)).toBeLessThan(80);
    expect(Math.abs(room1.widthMm - 3010)).toBeLessThan(80);
    const srs = planById("sersawya")!.floors[1];
    expect(Math.abs(srs.widthMm - 14500)).toBeLessThan(300);
    expect(Math.abs(srs.depthMm - 24150)).toBeLessThan(1500);
  });

  it("puts drawn racks inside their rooms with section levels", () => {
    for (const plan of WAREHOUSE_PLANS) {
      for (const f of plan.floors) {
        for (const r of f.rooms) {
          for (const [x, y, l, w] of r.racks || []) {
            expect(x).toBeGreaterThanOrEqual(r.x - 50);
            expect(y).toBeGreaterThanOrEqual(r.y - 50);
            expect(x + l).toBeLessThanOrEqual(r.x + r.lengthMm + 50);
            expect(y + w).toBeLessThanOrEqual(r.y + r.widthMm + 50);
          }
          if (r.racks?.length) expect(r.levelsMm!.length).toBeGreaterThan(0);
        }
      }
    }
    const diab = buildPlanLayouts("WH-D", planById("diab")!)[0];
    const rack = diab.racks.find((k) => k.zoneId?.endsWith("G-1"))!;
    expect(rack.levels.map((l) => l.heightMm)).toEqual([850, 700, 700, 750]);
    expect(rack.heightMm).toBe(3000);
  });

  it("builds layouts with unique stable ids per floor", () => {
    for (const plan of WAREHOUSE_PLANS) {
      const layouts = buildPlanLayouts("WH-X", plan);
      expect(new Set(layouts.map((l) => l.id)).size).toBe(layouts.length);
      expect(layouts[0].id).toBe(`WL-${plan.code}-F${plan.floors[0].index}`);
      const bins = layouts.flatMap((l) => allBins(l).map((b) => b.id));
      expect(new Set(bins).size).toBe(bins.length);
      expect(layouts.every((l) => l.racks.length > 0)).toBe(true);
      expect(planSummary(plan)).toHaveLength(plan.floors.length);
    }
  });

  it("guesses the matching system warehouse by name", () => {
    const whs = [
      { id: "1", name: "مخزن المحل الرئيسي" },
      { id: "2", name: "مخزن دياب" },
      { id: "3", name: "مخزن الفاره" },
      { id: "4", name: "مخزن السرساوية" },
    ];
    expect(WAREHOUSE_PLANS.map((p) => guessWarehouseForPlan(p, whs)?.id)).toEqual(["1", "2", "3", "4"]);
  });

  it("guesses the drawing plan from the selected warehouse name", () => {
    expect(guessPlanForWarehouse({ name: "مخزن الفاره" })?.id).toBe("fara");
    expect(guessPlanForWarehouse({ name: "مخزن دياب" })?.id).toBe("diab");
    expect(guessPlanForWarehouse({ name: "مخزن غير معروف" })).toBeUndefined();
  });

  it("does not show another warehouse layout when switching", () => {
    localStorage.clear();
    saveLayouts([
      { ...buildPlanLayouts("WH-SHOP", planById("shop")!)[0], warehouseId: "WH-SHOP", name: "مخزن 1 — أرضي" },
      { ...buildPlanLayouts("WH-FARA", planById("fara")!)[0], warehouseId: "WH-FARA", name: "مخزن الفارة — أرضي" },
    ]);
    expect(layoutsByWarehouse("WH-FARA").every((l) => l.warehouseId === "WH-FARA")).toBe(true);
    expect(layoutsByWarehouse("WH-FARA")[0].name).toMatch(/الفارة/);
    expect(layoutsByWarehouse("WH-SHOP")[0].name).toMatch(/مخزن 1/);
    expect(layoutsByWarehouse("WH-MISSING")).toEqual([]);
  });
});

describe("first-person walk physics", () => {
  const layout = buildPlanLayouts("WH-D", planById("diab")!)[0];
  const colliders = buildColliders(layout);

  it("spawns in a free spot inside the floor", () => {
    const s = findSpawn(layout, colliders);
    expect(blocked(s.x, s.z, colliders)).toBe(false);
    expect(s.x).toBeGreaterThan(0);
    expect(s.z).toBeGreaterThan(0);
  });

  it("does not walk through walls", () => {
    const wall = layout.obstacles.find((o) => o.kind === "wall" && o.lengthMm > 2000)!;
    const x = (wall.x + wall.lengthMm / 2) / 1000;
    const zBefore = wall.y / 1000 - 0.5;
    let pos = { x, z: zBefore };
    for (let i = 0; i < 60; i++) pos = moveWithCollision(pos, 0, 0.05, colliders);
    expect(pos.z).toBeLessThan(wall.y / 1000);
  });

  it("aims at the bin in front of the eye", () => {
    const bin = allBins(layout)[0];
    const cx = (bin.x + bin.lengthMm / 2) / 1000;
    const cy = (bin.z + bin.heightMm / 2) / 1000;
    const cz = (bin.y + bin.widthMm / 2) / 1000;
    const hit = aimedBin(layout, [cx, cy, cz - 1.5], [0, 0, 1]);
    expect(hit).not.toBeNull();
  });
});
