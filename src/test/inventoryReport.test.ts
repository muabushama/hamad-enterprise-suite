import { beforeEach, describe, expect, it } from "vitest";
import {
  buildInventoryReport,
  dailyPurchases,
  dailyShipments,
  inventoryByWarehouse,
} from "@/lib/inventoryReport";
import { saveCatalog, type CatalogProduct } from "@/lib/productCatalogStorage";
import { receiveStock, saveStockMovements } from "@/lib/stockMovementsStorage";
import { upsertLineHold } from "@/lib/salesHoldStorage";
import { saveWarehouses } from "@/lib/warehouses";

function product(partial: Partial<CatalogProduct>): CatalogProduct {
  return {
    id: partial.id || "P-1",
    nameAr: partial.nameAr || "منتج",
    ...partial,
  } as CatalogProduct;
}

const catalog: CatalogProduct[] = [
  product({
    id: "P-A",
    nameAr: "مفتاح إنجليزي",
    sku: "SKU-A",
    warehouseSku: "SKU-A",
    categoryPath: "عدد يدوية / مفاتيح",
    brand: "Stanley",
    originCountry: "الصين",
    openingQty: 10,
    defaultPurchasePrice: 100,
    defaultSalePrice: 150,
    // المفاتيح أسماء مخازن — زي ما بيكتبها syncCatalogQtyAfterMove
    stockByWarehouse: { "المخزن الرئيسي": { qty: 8 }, "مخزن الفرع": { qty: 2 } },
  }),
  product({
    id: "P-B",
    nameAr: "صنف نافد",
    sku: "SKU-B",
    warehouseSku: "SKU-B",
    categoryPath: "عدد يدوية / كماشات",
    brand: "Total",
    originCountry: "تركيا",
    defaultPurchasePrice: 50,
    defaultSalePrice: 80,
  }),
  product({
    id: "P-C",
    nameAr: "صنف منخفض",
    sku: "SKU-C",
    warehouseSku: "SKU-C",
    categoryPath: "كهرباء",
    brand: "Stanley",
    originCountry: "الصين",
    defaultPurchasePrice: 20,
    defaultSalePrice: 35,
  }),
];

describe("inventory report", () => {
  beforeEach(() => {
    localStorage.clear();
    saveWarehouses([
      { id: "WH-1", name: "المخزن الرئيسي" } as never,
      { id: "WH-2", name: "مخزن الفرع" } as never,
    ]);
    receiveStock({ sku: "SKU-A", productName: "مفتاح إنجليزي", qty: 10, refType: "opening", refId: "OP-A" });
    receiveStock({ sku: "SKU-C", productName: "صنف منخفض", qty: 3, refType: "opening", refId: "OP-C" });
    // الحركات بتعيد كتابة stockByWarehouse فنكتب الكتالوج بعدها
    saveCatalog(catalog);
  });

  it("computes quantity, opening, and both stock values per product", () => {
    const { rows } = buildInventoryReport();
    const a = rows.find((r) => r.id === "P-A")!;
    expect(a.qty).toBe(10);
    expect(a.openingQty).toBe(10);
    expect(a.unitCost).toBe(100);
    expect(a.costValue).toBe(1000);
    expect(a.saleValue).toBe(1500);
  });

  it("subtracts open cart holds from the sellable quantity", () => {
    upsertLineHold({ sessionId: "S-1", lineId: "L-1", sku: "SKU-A", productName: "مفتاح إنجليزي", qty: 4 });
    const a = buildInventoryReport().rows.find((r) => r.id === "P-A")!;
    expect(a.qty).toBe(10);
    expect(a.heldQty).toBe(4);
    expect(a.availableQty).toBe(6);
  });

  it("totals quantities and values across the filtered rows", () => {
    const { totals } = buildInventoryReport();
    expect(totals.products).toBe(3);
    expect(totals.qty).toBe(13);
    expect(totals.costValue).toBe(1060);
    expect(totals.outOfStock).toBe(1);
    expect(totals.lowStock).toBe(1);
  });

  it("filters by stock state", () => {
    expect(buildInventoryReport({ stockState: "out" }).rows.map((r) => r.id)).toEqual(["P-B"]);
    expect(buildInventoryReport({ stockState: "low" }).rows.map((r) => r.id)).toEqual(["P-C"]);
    expect(buildInventoryReport({ stockState: "in" }).rows.map((r) => r.id)).toEqual(["P-A", "P-C"]);
  });

  it("filters by warehouse, brand, origin, and free text", () => {
    expect(buildInventoryReport({ warehouseId: "WH-2" }).rows.map((r) => r.id)).toEqual(["P-A"]);
    expect(buildInventoryReport({ brand: "Stanley" }).rows.map((r) => r.id)).toEqual(["P-A", "P-C"]);
    expect(buildInventoryReport({ originCountry: "تركيا" }).rows.map((r) => r.id)).toEqual(["P-B"]);
    expect(buildInventoryReport({ search: "إنجليزي" }).rows.map((r) => r.id)).toEqual(["P-A"]);
    expect(buildInventoryReport({ categoryPath: "عدد يدوية" }).rows.map((r) => r.id)).toEqual([
      "P-A",
      "P-B",
    ]);
  });

  it("aggregates quantities per warehouse", () => {
    const slices = inventoryByWarehouse(buildInventoryReport().rows);
    expect(slices).toEqual([
      { warehouseId: "WH-1", warehouseName: "المخزن الرئيسي", qty: 8 },
      { warehouseId: "WH-2", warehouseName: "مخزن الفرع", qty: 2 },
    ]);
  });

  it("groups purchases and shipments by day, newest first", () => {
    saveStockMovements([
      { id: "M1", sku: "SKU-A", productName: "أ", date: "2026-09-01", refType: "purchase_invoice", refId: "PO-1", qtyIn: 5, qtyOut: 0 },
      { id: "M2", sku: "SKU-B", productName: "ب", date: "2026-09-01", refType: "purchase_invoice", refId: "PO-2", qtyIn: 3, qtyOut: 0 },
      { id: "M3", sku: "SKU-A", productName: "أ", date: "2026-09-05", refType: "purchase_invoice", refId: "PO-3", qtyIn: 7, qtyOut: 0 },
      { id: "M4", sku: "SKU-A", productName: "أ", date: "2026-09-03", refType: "transfer", refId: "TR-1", qtyIn: 4, qtyOut: 0 },
      { id: "M5", sku: "SKU-A", productName: "أ", date: "2026-09-03", refType: "sales_invoice", refId: "INV-1", qtyIn: 0, qtyOut: 2 },
    ]);

    const purchases = dailyPurchases();
    expect(purchases.map((r) => r.date)).toEqual(["2026-09-05", "2026-09-01"]);
    expect(purchases[1]).toMatchObject({ moves: 2, qtyIn: 8, refs: ["PO-1", "PO-2"] });

    expect(dailyShipments().map((r) => r.date)).toEqual(["2026-09-03"]);
    expect(dailyPurchases({ from: "2026-09-02" }).map((r) => r.date)).toEqual(["2026-09-05"]);
  });
});
