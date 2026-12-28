import { describe, expect, it } from "vitest";
import {
  applyPackKindToProduct,
  resolvePackKind,
  type CatalogProduct,
} from "@/lib/productCatalogStorage";
import {
  equivalentUnitLabels,
  lineAmountFromPiecePrice,
  qtyInBasePieces,
  resolvePiecesPerUnit,
  unitShipmentVolume,
} from "@/lib/unitPricing";

describe("invoice unit capacity math", () => {
  const saleUnits = [
    { unitName: "قطعة", piecesPerUnit: 1 },
    { unitName: "دستة", piecesPerUnit: 12 },
    { unitName: "كرتونة", piecesPerUnit: 240 },
  ];

  it("reads dozen and carton capacity from the product units", () => {
    expect(resolvePiecesPerUnit("قطعة", saleUnits)).toBe(1);
    expect(resolvePiecesPerUnit("دستة", saleUnits)).toBe(12);
    expect(resolvePiecesPerUnit("كرتونة", saleUnits)).toBe(240);
  });

  it("falls back to a 12-piece dozen when the product has no custom units", () => {
    expect(resolvePiecesPerUnit("دستة")).toBe(12);
    expect(resolvePiecesPerUnit("نص دستة")).toBe(6);
  });

  it("multiplies entered dozens by capacity for stock pieces", () => {
    expect(qtyInBasePieces(1, "دستة", saleUnits)).toBe(12);
    expect(qtyInBasePieces(2, "دستة", saleUnits)).toBe(24);
    expect(qtyInBasePieces(1, "كرتونة", saleUnits)).toBe(240);
    expect(qtyInBasePieces(240, "قطعة", saleUnits)).toBe(240);
  });

  it("converts a quantity into the product's other units", () => {
    const units = [
      { unitName: "قطعة", piecesPerUnit: 1 },
      { unitName: "دستة", piecesPerUnit: 12 },
      { unitName: "كرتونة", piecesPerUnit: 144 },
    ];
    expect(equivalentUnitLabels(12, "دستة", units)).toEqual(["1 كرتونة", "144 قطعة"]);
    expect(
      unitShipmentVolume(12, "دستة", [
        { unitName: "قطعة", piecesPerUnit: 1 },
        { unitName: "دستة", piecesPerUnit: 12, length: 30, width: 20, height: 10 },
        { unitName: "كرتونة", piecesPerUnit: 144 },
      ]),
    ).toMatchObject({ cbm: 0.006, cartons: 1 });
  });

  it("totals qty × pieces × piece price instead of treating a dozen as one piece", () => {
    expect(lineAmountFromPiecePrice(1, 20, "قطعة", saleUnits)).toBe(20);
    expect(lineAmountFromPiecePrice(1, 20, "دستة", saleUnits)).toBe(240);
    expect(lineAmountFromPiecePrice(20, 20, "دستة", saleUnits)).toBe(4800);
    expect(lineAmountFromPiecePrice(1, 20, "كرتونة", saleUnits)).toBe(4800);
    expect(lineAmountFromPiecePrice(240, 20, "قطعة", saleUnits)).toBe(4800);
  });
});

describe("pack kind piece / pair / set", () => {
  const base = {
    id: "P1",
    nameAr: "صنف",
    unitPiece: "قطعة",
    saleMode: "final",
    showInSales: true,
    saleUnits: [{ unitName: "قطعة", piecesPerUnit: 1 }],
  } as CatalogProduct;

  it("makes a pair of 2 pieces and allows selling a single piece when split", () => {
    const pair = applyPackKindToProduct(base, "pair");
    expect(resolvePackKind(pair)).toBe("pair");
    expect(pair.saleUnits?.map((u) => u.unitName)).toEqual(["جوز", "قطعة"]);
    expect(resolvePiecesPerUnit("جوز", pair.saleUnits)).toBe(2);
    expect(qtyInBasePieces(1, "جوز", pair.saleUnits)).toBe(2);
    expect(qtyInBasePieces(1, "قطعة", pair.saleUnits)).toBe(1);
  });

  it("sells the pair only when split is off", () => {
    const pair = applyPackKindToProduct(base, "pair", { allowSplit: false });
    expect(pair.saleUnits?.map((u) => u.unitName)).toEqual(["جوز"]);
    expect(qtyInBasePieces(1, "جوز", pair.saleUnits)).toBe(2);
  });

  it("makes a set with N pieces and optional piece sale", () => {
    const set = applyPackKindToProduct(base, "set", { setPieces: 5, allowSplit: true });
    expect(resolvePackKind(set)).toBe("set");
    expect(resolvePiecesPerUnit("طقم", set.saleUnits)).toBe(5);
    expect(qtyInBasePieces(1, "طقم", set.saleUnits)).toBe(5);
    expect(qtyInBasePieces(1, "قطعة", set.saleUnits)).toBe(1);
  });

  it("keeps extra carton units when switching pack kind", () => {
    const withCarton = {
      ...base,
      saleUnits: [
        { unitName: "قطعة", piecesPerUnit: 1 },
        { unitName: "كرتونة", piecesPerUnit: 24, length: 40, width: 30, height: 20 },
      ],
    } as CatalogProduct;
    const pair = applyPackKindToProduct(withCarton, "pair");
    expect(pair.saleUnits?.some((u) => u.unitName === "كرتونة" && u.length === 40)).toBe(true);
  });

  it("builds a set from custom inner units like cartons and pairs", () => {
    const withCarton = {
      ...base,
      saleUnits: [
        { unitName: "قطعة", piecesPerUnit: 1 },
        { unitName: "كرتونة", piecesPerUnit: 12 },
      ],
    } as CatalogProduct;
    const set = applyPackKindToProduct(withCarton, "set", {
      allowSplit: true,
      setInners: [
        { unitName: "كرتونة", qty: 2 },
        { unitName: "جوز", qty: 1 },
      ],
    });
    const pack = set.saleUnits?.find((u) => u.unitName === "طقم");
    expect(pack?.innerUnits).toEqual([
      { unitName: "كرتونة", qty: 2 },
      { unitName: "جوز", qty: 1 },
    ]);
    expect(pack?.piecesPerUnit).toBe(26);
    expect(qtyInBasePieces(1, "طقم", set.saleUnits)).toBe(26);
    expect(set.saleUnits?.some((u) => u.unitName === "جوز")).toBe(true);
    expect(set.saleUnits?.some((u) => u.unitName === "كرتونة")).toBe(true);
  });
});
