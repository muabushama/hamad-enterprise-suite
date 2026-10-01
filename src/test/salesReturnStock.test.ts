import { beforeEach, describe, expect, it } from "vitest";
import {
  applySalesInvoiceStock,
  applySalesReturnStock,
  reverseSalesReturnStock,
} from "@/lib/invoiceStockOps";
import { getAvailableQty, receiveStock } from "@/lib/stockMovementsStorage";
import { loadCatalog, saveCatalog, type CatalogProduct } from "@/lib/productCatalogStorage";

const SKU = "RET-SKU-1";
const PAIR_SKU = "RET-SKU-PAIR";

function product(partial: Partial<CatalogProduct> = {}): CatalogProduct {
  return {
    id: partial.id || "P-RET-1",
    nameAr: partial.nameAr || "صنف مرتجع",
    sku: partial.sku || SKU,
    warehouseSku: partial.warehouseSku || SKU,
    ...partial,
  } as CatalogProduct;
}

function seedStock(sku: string, qty: number) {
  receiveStock({
    sku,
    productName: sku,
    qty,
    refType: "opening",
    refId: `OPEN-${sku}`,
  });
}

describe("sales return stock sync", () => {
  beforeEach(() => {
    localStorage.clear();
    saveCatalog([
      product(),
      product({
        id: "P-RET-PAIR",
        nameAr: "صنف بجانبين",
        sku: PAIR_SKU,
        warehouseSku: PAIR_SKU,
        sideKind: "left_right",
        sideStock: { a: 10, b: 10 },
      }),
    ]);
  });

  it("puts returned quantities back into stock", () => {
    seedStock(SKU, 10);
    applySalesInvoiceStock({
      invoiceId: "INV-1",
      items: [{ sku: SKU, name: "صنف مرتجع", qty: 4 }],
    });
    expect(getAvailableQty(SKU)).toBe(6);

    const moved = applySalesReturnStock({
      returnId: "RET-1",
      items: [{ sku: SKU, name: "صنف مرتجع", qty: 4 }],
    });
    expect(moved).toBe(1);
    expect(getAvailableQty(SKU)).toBe(10);
  });

  it("returns two stock units for every pair — same rule as the sale", () => {
    seedStock(PAIR_SKU, 20);
    applySalesInvoiceStock({
      invoiceId: "INV-2",
      items: [{ sku: PAIR_SKU, name: "صنف بجانبين", qty: 3, side: "pair", sideKind: "left_right" }],
    });
    expect(getAvailableQty(PAIR_SKU)).toBe(14);

    applySalesReturnStock({
      returnId: "RET-2",
      items: [{ sku: PAIR_SKU, name: "صنف بجانبين", qty: 3, side: "pair", sideKind: "left_right" }],
    });
    expect(getAvailableQty(PAIR_SKU)).toBe(20);
  });

  it("restores the per-side catalog counters that the sale consumed", () => {
    seedStock(PAIR_SKU, 20);
    applySalesInvoiceStock({
      invoiceId: "INV-3",
      items: [{ sku: PAIR_SKU, name: "صنف بجانبين", qty: 2, side: "a", sideKind: "left_right" }],
    });
    const afterSale = loadCatalog().find((p) => p.id === "P-RET-PAIR");
    expect(afterSale?.sideStock).toEqual({ a: 8, b: 10 });

    applySalesReturnStock({
      returnId: "RET-3",
      items: [{ sku: PAIR_SKU, name: "صنف بجانبين", qty: 2, side: "a", sideKind: "left_right" }],
    });
    const afterReturn = loadCatalog().find((p) => p.id === "P-RET-PAIR");
    expect(afterReturn?.sideStock).toEqual({ a: 10, b: 10 });
  });

  it("does not double-count when the same return is applied twice", () => {
    seedStock(SKU, 10);
    applySalesReturnStock({ returnId: "RET-4", items: [{ sku: SKU, name: "صنف مرتجع", qty: 5 }] });
    applySalesReturnStock({ returnId: "RET-4", items: [{ sku: SKU, name: "صنف مرتجع", qty: 5 }] });
    expect(getAvailableQty(SKU)).toBe(15);
  });

  it("skips lines without a resolvable sku", () => {
    seedStock(SKU, 10);
    const moved = applySalesReturnStock({
      returnId: "RET-5",
      items: [{ sku: "", name: "صنف مجهول", qty: 3 }],
    });
    expect(moved).toBe(0);
    expect(getAvailableQty(SKU)).toBe(10);
  });

  it("reverses the returned quantity when the return row is deleted", () => {
    seedStock(SKU, 10);
    applySalesReturnStock({ returnId: "RET-6", items: [{ sku: SKU, name: "صنف مرتجع", qty: 4 }] });
    expect(getAvailableQty(SKU)).toBe(14);

    const reversed = reverseSalesReturnStock("RET-6");
    expect(reversed).toBe(1);
    expect(getAvailableQty(SKU)).toBe(10);
  });

  it("reports nothing to reverse for an unknown return", () => {
    seedStock(SKU, 10);
    expect(reverseSalesReturnStock("RET-MISSING")).toBe(0);
    expect(getAvailableQty(SKU)).toBe(10);
  });
});
