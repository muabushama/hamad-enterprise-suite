import { describe, expect, it } from "vitest";
import {
  computePiecesPerUnit,
  describePiecesAsUnits,
  formatInnerUnitsLabel,
  isPieceUnit,
  recomputeAllUnitPieces,
  type ProductUnit,
} from "@/lib/productMetaStorage";

const units: ProductUnit[] = [
  { id: "U-1", name: "قطعة", shortName: "ق", piecesPerUnit: 1 },
  { id: "U-2", name: "دستة", shortName: "دستة", piecesPerUnit: 12, innerUnits: [{ unitId: "U-1", unitName: "قطعة", qty: 12 }] },
  { id: "U-half", name: "نص دستة", shortName: "نص", piecesPerUnit: 6, innerUnits: [{ unitId: "U-1", unitName: "قطعة", qty: 6 }] },
  { id: "U-3", name: "جوز", shortName: "جوز", piecesPerUnit: 2, pairKind: "mixed", innerUnits: [{ unitId: "U-1", unitName: "قطعة", qty: 2 }] },
  {
    id: "U-6",
    name: "كرتونة",
    shortName: "كرت",
    piecesPerUnit: 1,
    innerUnits: [
      { unitId: "U-2", unitName: "دستة", qty: 10 },
      { unitId: "U-half", unitName: "نص دستة", qty: 1 },
      { unitId: "U-3", unitName: "جوز", qty: 2 },
      { unitId: "U-1", unitName: "قطعة", qty: 3 },
    ],
  },
];

describe("nested product units", () => {
  it("does not treat carton as deletable piece unit", () => {
    expect(isPieceUnit(units[0])).toBe(true);
    expect(isPieceUnit(units[4])).toBe(false);
  });

  it("computes carton with mixed inner units recursively", () => {
    const carton = units.find((u) => u.id === "U-6")!;
    // 10*12 + 1*6 + 2*2 + 3 = 120 + 6 + 4 + 3 = 133
    expect(computePiecesPerUnit(carton, units)).toBe(133);
  });

  it("describes 12 pieces as a dozen", () => {
    const recomputed = recomputeAllUnitPieces(units);
    expect(describePiecesAsUnits(12, recomputed)).toContain("دستة");
  });

  it("formats inner unit labels", () => {
    const carton = recomputeAllUnitPieces(units).find((u) => u.id === "U-6")!;
    expect(formatInnerUnitsLabel(carton)).toContain("دستة");
    expect(formatInnerUnitsLabel(carton)).toContain("133");
  });
});
