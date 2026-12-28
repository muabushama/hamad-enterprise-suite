import { describe, expect, it } from "vitest";
import {
  applyCartonShippingFromSaleUnits,
  boxCbm,
  isCartonSaleUnit,
  parsePiecesPerCarton,
  resolveProductBox,
  shippingPatchFromCartonUnit,
  type CatalogProduct,
} from "@/lib/productCatalogStorage";
import {
  cmToMm,
  formatCmInput,
  mmToCm,
  parseCmInputToMm,
  parsePlainNumber,
} from "@/lib/container/units";

function stubProduct(over: Partial<CatalogProduct> = {}): CatalogProduct {
  return {
    id: "P1",
    nameAr: "صنف",
    unitPiece: "قطعة",
    saleMode: "final",
    showInSales: true,
    ...over,
  } as CatalogProduct;
}

describe("shipping dimensions cm ↔ mm", () => {
  it("converts centimeters to millimeters for the packing engine", () => {
    expect(cmToMm(30)).toBe(300);
    expect(cmToMm(30.5)).toBe(305);
    expect(mmToCm(300)).toBe(30);
  });

  it("parses carton fields in cm including Arabic digits and decimals", () => {
    expect(parseCmInputToMm("30")).toBe(300);
    expect(parseCmInputToMm("30.5")).toBe(305);
    expect(parseCmInputToMm("٣٠٫٥")).toBe(305);
    expect(parseCmInputToMm("")).toBeUndefined();
    expect(parseCmInputToMm(".")).toBeUndefined();
  });

  it("shows stored mm values back as compact cm text", () => {
    expect(formatCmInput(300)).toBe("30");
    expect(formatCmInput(305)).toBe("30.5");
    expect(formatCmInput(undefined)).toBe("");
  });

  it("computes CBM from cm-entered boxes the same as mm internally", () => {
    const lengthMm = parseCmInputToMm("40")!;
    const widthMm = parseCmInputToMm("30")!;
    const heightMm = parseCmInputToMm("20")!;
    expect(boxCbm({ lengthMm, widthMm, heightMm })).toBeCloseTo(0.024, 6);
  });

  it("parses weight/qty drafts without forcing integers", () => {
    expect(parsePlainNumber("1.5")).toBe(1.5);
    expect(parsePlainNumber("")).toBeUndefined();
  });
});

describe("carton unit dims → shipping / containers", () => {
  it("detects carton unit names", () => {
    expect(isCartonSaleUnit({ unitName: "كرتونة" })).toBe(true);
    expect(isCartonSaleUnit({ unitName: "carton" })).toBe(true);
    expect(isCartonSaleUnit({ unitName: "قطعة" })).toBe(false);
    expect(isCartonSaleUnit({ unitName: "دستة" })).toBe(false);
  });

  it("copies carton cm dims into shipping mm, CBM, and pieces", () => {
    const patch = shippingPatchFromCartonUnit({
      unitName: "كرتونة",
      piecesPerUnit: 12,
      length: 40,
      width: 30,
      height: 20,
    });
    expect(patch.packLengthMm).toBe(400);
    expect(patch.packWidthMm).toBe(300);
    expect(patch.packHeightMm).toBe(200);
    expect(patch.piecesPerCarton).toBe(12);
    expect(patch.cbm).toBeCloseTo(0.024, 6);
    expect(patch.cartonDetails).toContain("12");
  });

  it("overwrites shipping fields when the carton unit is saved", () => {
    const product = stubProduct({
      packLengthMm: 100,
      packWidthMm: 100,
      packHeightMm: 100,
      piecesPerCarton: 1,
      saleUnits: [
        { unitName: "قطعة", piecesPerUnit: 1 },
        { unitName: "كرتونة", piecesPerUnit: 24, length: 50, width: 40, height: 30 },
      ],
    });
    const next = applyCartonShippingFromSaleUnits(product, product.saleUnits, "overwrite");
    expect(next.packLengthMm).toBe(500);
    expect(next.packWidthMm).toBe(400);
    expect(next.packHeightMm).toBe(300);
    expect(next.piecesPerCarton).toBe(24);
  });

  it("does not overwrite existing shipping dims in fill-empty mode", () => {
    const product = stubProduct({
      packLengthMm: 111,
      packWidthMm: 222,
      packHeightMm: 333,
      piecesPerCarton: 9,
      saleUnits: [{ unitName: "كرتونة", piecesPerUnit: 12, length: 40, width: 30, height: 20 }],
    });
    const next = applyCartonShippingFromSaleUnits(product, product.saleUnits, "fill-empty");
    expect(next.packLengthMm).toBe(111);
    expect(next.piecesPerCarton).toBe(9);
  });

  it("fills empty shipping from carton unit without touching piece units", () => {
    const product = stubProduct({
      saleUnits: [
        { unitName: "قطعة", piecesPerUnit: 1, length: 5, width: 5, height: 5 },
        { unitName: "كرتونة", piecesPerUnit: 12, length: 40, width: 30, height: 20 },
      ],
    });
    const next = applyCartonShippingFromSaleUnits(product, product.saleUnits, "fill-empty");
    expect(next.packLengthMm).toBe(400);
    expect(next.packWidthMm).toBe(300);
    expect(next.packHeightMm).toBe(200);
    expect(next.piecesPerCarton).toBe(12);
  });

  it("uses carton unit dims in the container box when pack fields are empty", () => {
    const box = resolveProductBox(
      stubProduct({
        saleUnits: [{ unitName: "كرتونة", piecesPerUnit: 12, length: 40, width: 30, height: 20 }],
      }),
    );
    expect(box.lengthMm).toBe(400);
    expect(box.widthMm).toBe(300);
    expect(box.heightMm).toBe(200);
    expect(box.estimated).toBe(false);
  });

  it("reads pieces per carton from the carton unit", () => {
    expect(
      parsePiecesPerCarton(
        stubProduct({
          saleUnits: [{ unitName: "كرتونة", piecesPerUnit: 24 }],
        }),
      ),
    ).toBe(24);
  });
});
