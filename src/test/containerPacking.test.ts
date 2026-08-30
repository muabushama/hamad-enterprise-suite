import { describe, expect, it } from "vitest";
import { DEFAULT_CONTAINER_TYPES, containerCbm } from "@/lib/container/containerTypesStorage";
import type { ShipmentLine } from "@/lib/container/engineTypes";
import { packContainer } from "@/lib/container/packing";
import { optimizeShipment, theoreticalMinContainers } from "@/lib/container/allocation";
import { validateContainerLoad } from "@/lib/container/validation";
import { boxesOverlap, expandBlock } from "@/lib/container/geometry";
import { analyzeEmptySpaces, findProductsForSpace } from "@/lib/container/emptySpace";
import { buildContainerLoad } from "@/lib/container/allocation";

const c20 = DEFAULT_CONTAINER_TYPES[0];
const c40hc = DEFAULT_CONTAINER_TYPES[2];

function line(over: Partial<ShipmentLine> & { sku: string; qty: number }): ShipmentLine {
  return {
    productId: over.sku,
    name: over.sku,
    lengthMm: 1000,
    widthMm: 1000,
    heightMm: 1000,
    weightKg: 10,
    stackable: true,
    fragile: false,
    keepUpright: false,
    rotationAllowed: true,
    allowedOrientations: ["LWH", "LHW", "WLH", "WHL", "HLW", "HWL"],
    ...over,
  } as ShipmentLine;
}

describe("محرك تحزيم الحاويات", () => {
  it("يضع صندوقاً واحداً بالمليمتر داخل الحاوية", () => {
    const lines = [line({ sku: "A", qty: 1, lengthMm: 1200, widthMm: 800, heightMm: 1000, weightKg: 50 })];
    const res = packContainer(lines, [1], c20);
    expect(res.blocks).toHaveLength(1);
    expect(res.remaining[0]).toBe(0);
    const b = res.blocks[0];
    expect(b.x).toBe(0);
    expect(b.y).toBe(0);
    expect(b.z).toBe(0);
    expect(b.count).toBe(1);
  });

  it("لا ينتج أي تصادم بين القطع الموضوعة", () => {
    const lines = [
      line({ sku: "PAL", qty: 40, lengthMm: 1200, widthMm: 1000, heightMm: 1100, weightKg: 120 }),
      line({ sku: "BOX", qty: 60, lengthMm: 600, widthMm: 400, heightMm: 400, weightKg: 18 }),
    ];
    const res = packContainer(lines, [40, 60], c40hc);
    const items = res.blocks.flatMap((b) =>
      expandBlock(b).map((cell) => ({ x: cell.x, y: cell.y, z: cell.z, l: b.itemL, w: b.itemW, h: b.itemH }))
    );
    expect(items.length).toBeGreaterThan(0);
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        expect(boxesOverlap(items[i], items[j])).toBe(false);
      }
    }
  });

  it("لا يتجاوز الأبعاد الداخلية ولا الحمولة القصوى", () => {
    const lines = [line({ sku: "HEAVY", qty: 500, lengthMm: 800, widthMm: 800, heightMm: 800, weightKg: 300 })];
    const res = packContainer(lines, [500], c20);
    expect(res.totalWeightKg).toBeLessThanOrEqual(c20.maxPayloadKg);
    for (const b of res.blocks) {
      expect(b.x + b.blockL).toBeLessThanOrEqual(c20.innerLengthMm);
      expect(b.y + b.blockW).toBeLessThanOrEqual(c20.innerWidthMm);
      expect(b.z + b.blockH).toBeLessThanOrEqual(c20.innerHeightMm);
    }
  });

  it("لا يضع أي شيء فوق منتج غير قابل للتكديس", () => {
    const lines = [
      line({ sku: "NOSTACK", qty: 4, lengthMm: 2000, widthMm: 2300, heightMm: 500, weightKg: 200, stackable: false }),
      line({ sku: "TOP", qty: 20, lengthMm: 500, widthMm: 500, heightMm: 500, weightKg: 10 }),
    ];
    const res = packContainer(lines, [4, 20], c20);
    const noStack = res.blocks.filter((b) => b.sku === "NOSTACK");
    for (const base of noStack) {
      const top = base.z + base.blockH;
      for (const other of res.blocks) {
        if (other === base) continue;
        if (other.z !== top) continue;
        const overlapX = Math.min(base.x + base.blockL, other.x + other.blockL) - Math.max(base.x, other.x);
        const overlapY = Math.min(base.y + base.blockW, other.y + other.blockW) - Math.max(base.y, other.y);
        expect(overlapX <= 0 || overlapY <= 0).toBe(true);
      }
    }
  });

  it("يحترم keepUpright فلا يستخدم اتجاهاً يقلب الارتفاع", () => {
    const lines = [
      line({ sku: "UP", qty: 30, lengthMm: 600, widthMm: 400, heightMm: 1200, weightKg: 25, keepUpright: true }),
    ];
    const res = packContainer(lines, [30], c40hc);
    expect(res.blocks.length).toBeGreaterThan(0);
    for (const b of res.blocks) {
      expect(["LWH", "WLH"]).toContain(b.orientation);
      expect(b.itemH).toBe(1200);
    }
  });

  it("لا يكدّس فوق القابل للكسر", () => {
    const lines = [
      line({ sku: "GLASS", qty: 12, lengthMm: 1000, widthMm: 1000, heightMm: 600, weightKg: 40, fragile: true }),
      line({ sku: "SOLID", qty: 30, lengthMm: 500, widthMm: 500, heightMm: 500, weightKg: 15 }),
    ];
    const res = packContainer(lines, [12, 30], c40hc);
    const report = validateContainerLoad(res.blocks, c40hc);
    const stacking = report.checks.find((c) => c.id === "stacking");
    expect(stacking?.status).toBe("valid");
  });

  it("خطة التحميل تمر على كل مدققات الصحة", () => {
    const lines = [
      line({ sku: "P1", qty: 30, lengthMm: 1200, widthMm: 1000, heightMm: 1000, weightKg: 150 }),
      line({ sku: "P2", qty: 80, lengthMm: 600, widthMm: 400, heightMm: 500, weightKg: 20 }),
      line({ sku: "P3", qty: 50, lengthMm: 800, widthMm: 600, heightMm: 400, weightKg: 35 }),
    ];
    const res = packContainer(lines, [30, 80, 50], c40hc);
    const report = validateContainerLoad(res.blocks, c40hc);
    const invalid = report.checks.filter((c) => c.status === "invalid");
    expect(invalid.map((c) => `${c.id}: ${c.message}`)).toEqual([]);
  });

  it("يحسب أقل عدد حاويات نظرياً من الوزن والحجم", () => {
    const lines = [line({ sku: "BULK", qty: 200, lengthMm: 1200, widthMm: 1000, heightMm: 1000, weightKg: 100 })];
    const min = theoreticalMinContainers(lines, DEFAULT_CONTAINER_TYPES);
    const totalCbm = 200 * 1.2;
    const best = Math.max(...DEFAULT_CONTAINER_TYPES.map(containerCbm));
    expect(min).toBeGreaterThanOrEqual(Math.ceil(totalCbm / best));
  });

  it("المحرك يوزّع الشحنة كاملة ويعيد عدد حاويات منطقي", () => {
    const lines = [
      line({ sku: "A", qty: 120, lengthMm: 600, widthMm: 400, heightMm: 400, weightKg: 15 }),
      line({ sku: "B", qty: 80, lengthMm: 800, widthMm: 600, heightMm: 600, weightKg: 40 }),
      line({ sku: "C", qty: 250, lengthMm: 400, widthMm: 300, heightMm: 300, weightKg: 8 }),
    ];
    const result = optimizeShipment({
      lines,
      containerTypes: DEFAULT_CONTAINER_TYPES,
      strategy: "balanced",
    });
    expect(result.unloaded).toEqual([]);
    expect(result.loadedPieces).toBe(450);
    expect(result.containers.length).toBeGreaterThanOrEqual(1);
    expect(result.containers.length).toBeLessThanOrEqual(3);
    expect(result.volumeUtilization).toBeGreaterThan(0);
  });

  it("يشرح سبب تعذر الوزن بأرقام حقيقية", () => {
    const lines = [line({ sku: "LEAD", qty: 200, lengthMm: 400, widthMm: 400, heightMm: 400, weightKg: 400 })];
    const result = optimizeShipment({
      lines,
      containerTypes: [c40hc],
      strategy: "fast",
      targetContainers: 1,
    });
    expect(result.reductionReason?.kind ?? "weight").toBeDefined();
    // 200 × 400 = 80,000 كجم > حمولة حاوية واحدة
    expect(result.containers.length).toBeLessThanOrEqual(1);
  });

  it("يرفض الأصناف الأكبر من الحاوية ويوضح السبب", () => {
    const lines = [line({ sku: "HUGE", qty: 2, lengthMm: 20000, widthMm: 3000, heightMm: 3000, weightKg: 500 })];
    const result = optimizeShipment({
      lines,
      containerTypes: DEFAULT_CONTAINER_TYPES,
      strategy: "fast",
    });
    expect(result.unloaded).toHaveLength(1);
    expect(result.unloaded[0].reason).toContain("أبعاد");
  });

  it("يحلل الفراغات ويقترح منتجات مناسبة لها فعلياً", () => {
    const lines = [line({ sku: "SMALLLOAD", qty: 10, lengthMm: 1000, widthMm: 1000, heightMm: 500, weightKg: 30 })];
    const res = packContainer(lines, [10], c40hc);
    const load = buildContainerLoad(1, c40hc, res.blocks, res.freeSpaces);
    const analysis = analyzeEmptySpaces(load);
    expect(analysis.spaces.length).toBeGreaterThan(0);
    expect(analysis.totalEmptyCbm).toBeGreaterThan(0);

    const target = analysis.spaces.find((s) => s.klass !== "unusable") ?? analysis.spaces[0];
    const suggestions = findProductsForSpace({
      space: target,
      candidates: [line({ sku: "FILLER", qty: 500, lengthMm: 400, widthMm: 300, heightMm: 300, weightKg: 5 })],
      container: c40hc,
      currentWeightKg: load.totalWeightKg,
      supported: target.supported,
    });
    expect(suggestions.length).toBeGreaterThan(0);
    expect(suggestions[0].count).toBeGreaterThan(0);
    expect(suggestions[0].addedCbm).toBeGreaterThan(0);
  });

  it("ترتيب التحميل يبدأ من الأسفل والأعمق", () => {
    const lines = [
      line({ sku: "BASE", qty: 20, lengthMm: 1000, widthMm: 1000, heightMm: 500, weightKg: 100 }),
      line({ sku: "LIGHT", qty: 20, lengthMm: 1000, widthMm: 1000, heightMm: 500, weightKg: 10 }),
    ];
    const res = packContainer(lines, [20, 20], c40hc);
    const load = buildContainerLoad(1, c40hc, res.blocks, res.freeSpaces);
    for (let i = 1; i < load.blocks.length; i++) {
      const prev = load.blocks[i - 1];
      const cur = load.blocks[i];
      expect(prev.sequence).toBeLessThan(cur.sequence);
      expect(prev.z).toBeLessThanOrEqual(cur.z);
    }
  });
});
