import { describe, expect, it } from "vitest";
import { buildMokhzan1Layouts, planFloors, planSummary, FLOOR_HEIGHT_MM } from "@/lib/slotting/mokhzan1Plan";
import { allBins } from "@/lib/slotting/layoutStorage";

describe("مخزن 1 — المخطط المستخرج من الرسم الهندسي", () => {
  it("يحتوي على ثلاثة أدوار بالأسماء الصحيحة", () => {
    const floors = planFloors();
    expect(floors).toHaveLength(3);
    expect(floors.map((f) => f.name)).toEqual(["أرضي", "أول", "ثاني"]);
  });

  it("أبعاد الأدوار مطابقة للرسم بهامش 10 سم", () => {
    const [g, f1, f2] = planFloors();
    expect(g.widthMm).toBeGreaterThan(9100);
    expect(g.widthMm).toBeLessThan(9400);
    expect(g.depthMm).toBeGreaterThan(11900);
    expect(g.depthMm).toBeLessThan(12200);
    expect(f1.depthMm).toBeCloseTo(12870, -2);
    expect(f2.depthMm).toBeCloseTo(12870, -2);
  });

  it("كل دور له جدران وارتفاع 3 متر", () => {
    for (const f of planFloors()) {
      expect(f.walls.length).toBeGreaterThan(20);
      expect(f.heightMm).toBe(FLOOR_HEIGHT_MM);
    }
  });

  it("المنور والسلالم ودورة المياه غير قابلة للتخزين", () => {
    for (const f of planFloors()) {
      const blocked = (f.rooms || []).filter((r) => !r.storable).map((r) => r.name);
      expect(blocked).toContain("منور");
      expect(blocked).toContain("سلالم");
      expect(blocked).toContain("دورة مياه");
    }
  });

  it("الغرف كلها داخل حدود الدور", () => {
    for (const f of planFloors()) {
      for (const r of f.rooms || []) {
        expect(r.x).toBeGreaterThanOrEqual(0);
        expect(r.y).toBeGreaterThanOrEqual(0);
        expect(r.x + r.lengthMm).toBeLessThanOrEqual(f.widthMm + 50);
        expect(r.y + r.widthMm).toBeLessThanOrEqual(f.depthMm + 50);
      }
    }
  });

  it("يبني ثلاثة تخطيطات فيها مناطق ورفوف وباكيات", () => {
    const layouts = buildMokhzan1Layouts("WH-1");
    expect(layouts).toHaveLength(3);
    for (const l of layouts) {
      expect(l.zones.length).toBeGreaterThan(0);
      expect(l.racks.length).toBeGreaterThan(0);
      expect(allBins(l).length).toBeGreaterThan(0);
      expect(l.obstacles.length).toBeGreaterThan(20);
    }
  });

  it("الرفوف لا تقع داخل المناطق الممنوعة", () => {
    for (const l of buildMokhzan1Layouts("WH-1")) {
      const forbidden = l.obstacles.filter((o) => o.kind === "forbidden");
      for (const rack of l.racks) {
        for (const fb of forbidden) {
          const overlap =
            rack.x < fb.x + fb.lengthMm &&
            rack.x + rack.lengthMm > fb.x &&
            rack.y < fb.y + fb.widthMm &&
            rack.y + rack.widthMm > fb.y;
          expect(overlap).toBe(false);
        }
      }
    }
  });

  it("الملخص يعطي مساحة مستغلة أقل من مساحة الدور", () => {
    for (const s of planSummary()) {
      expect(s.usableM2).toBeGreaterThan(0);
      expect(s.usableM2).toBeLessThan(s.areaM2);
      expect(s.storableRooms).toBeGreaterThan(0);
    }
  });
});
