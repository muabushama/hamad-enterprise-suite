import { describe, expect, it } from "vitest";
import {
  isBranchStockSelected,
  isWarehouseStockSelected,
  toggleBranchStockBranch,
  toggleBranchStockWarehouse,
  setBranchStockQty,
  resolveStockWarehouseIds,
  withSupplierLinks,
  type CatalogProduct,
} from "@/lib/productCatalogStorage";
import { unitLabelsForIds, type ProductUnit } from "@/lib/productMetaStorage";

const units: ProductUnit[] = [
  { id: "U-1", name: "قطعة", shortName: "ق", piecesPerUnit: 1 },
  { id: "U-6", name: "كرتونة", shortName: "كرت", piecesPerUnit: 144 },
];

function product(partial: Partial<CatalogProduct> = {}): CatalogProduct {
  return {
    id: "CAT-1",
    nameAr: "منتج",
    supplierCodes: [],
    barcodes: [],
    unitPiece: "قطعة",
    saleMode: "final",
    showInSales: true,
    ...partial,
  };
}

describe("supplier unit labels", () => {
  it("maps unit ids to names and skips unknown ids", () => {
    expect(unitLabelsForIds(["U-6", "missing", "U-1"], units)).toEqual(["كرتونة", "قطعة"]);
    expect(unitLabelsForIds(undefined, units)).toEqual([]);
  });

  it("keeps supplier unit ids on the product link", () => {
    const next = withSupplierLinks(product(), [
      {
        supplierId: "SUP-1",
        supplierName: "مورد",
        codePrefix: "et123",
        unitIds: ["U-1", "U-6", "U-6"],
      },
    ]);
    expect(next.supplierLinks?.[0].unitIds).toEqual(["U-1", "U-6"]);
  });
});

describe("activity branch multi warehouse selection", () => {
  it("lets one product pick several branches and several warehouses", () => {
    let rows = toggleBranchStockBranch([], "BR03", true);
    rows = toggleBranchStockWarehouse(rows, "BR03", { id: "WH-A", name: "مخزن البرج" }, true);
    rows = toggleBranchStockWarehouse(rows, "BR03", { id: "WH-B", name: "مخزن دياب" }, true);
    rows = toggleBranchStockBranch(rows, "BR02", true);
    rows = toggleBranchStockWarehouse(rows, "BR02", { id: "WH-C", name: "محل" }, true);

    expect(isBranchStockSelected(rows, "BR03")).toBe(true);
    expect(isBranchStockSelected(rows, "BR02")).toBe(true);
    expect(isWarehouseStockSelected(rows, "WH-A")).toBe(true);
    expect(isWarehouseStockSelected(rows, "WH-B")).toBe(true);
    expect(isWarehouseStockSelected(rows, "WH-C")).toBe(true);
    expect(rows.filter((s) => s.branchId === "BR03")).toHaveLength(2);
  });

  it("keeps the branch selected after the last warehouse is unchecked", () => {
    let rows = toggleBranchStockWarehouse([], "BR03", { id: "WH-A", name: "مخزن البرج" }, true);
    rows = toggleBranchStockWarehouse(rows, "BR03", { id: "WH-A", name: "مخزن البرج" }, false);
    expect(isBranchStockSelected(rows, "BR03")).toBe(true);
    expect(resolveStockWarehouseIds(rows[0] || { branchId: "BR03", qty: 0 })).toEqual([]);
  });

  it("sets qty on a specific warehouse row", () => {
    let rows = toggleBranchStockWarehouse([], "BR03", { id: "WH-A", name: "مخزن البرج" }, true);
    rows = toggleBranchStockWarehouse(rows, "BR03", { id: "WH-B", name: "مخزن دياب" }, true);
    rows = setBranchStockQty(rows, { branchId: "BR03", warehouseId: "WH-B" }, 8);
    expect(rows.find((s) => s.warehouseId === "WH-A")?.qty).toBe(0);
    expect(rows.find((s) => s.warehouseId === "WH-B")?.qty).toBe(8);
  });
});
