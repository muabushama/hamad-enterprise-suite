import { beforeEach, describe, expect, it } from "vitest";
import { saveCatalog, type CatalogProduct } from "@/lib/productCatalogStorage";
import { catalogProductsPendingPlacement, catalogUnplacedQty } from "@/lib/productCatalogStorage";
import { saveInventory, type InventoryItem } from "@/lib/inventoryStorage";
import { sumInventoryQty } from "@/lib/inventorySync";
import { placeCatalogProduct } from "@/lib/productPlacement";

function product(partial: Partial<CatalogProduct> = {}): CatalogProduct {
  return {
    id: "CAT-P1",
    nameAr: "دراجة اختبار",
    sku: "SKU-P1",
    warehouseSku: "WH-P1",
    pendingPlacement: true,
    openingQty: 100,
    ...partial,
  } as CatalogProduct;
}

function inv(partial: Partial<InventoryItem> & Pick<InventoryItem, "productCode" | "qty" | "warehouseName">): InventoryItem {
  return {
    id: partial.id || `ITM-${partial.productCode}`,
    productCode: partial.productCode,
    warehouseCode: "MK000",
    name: "دراجة اختبار",
    category: "عام",
    origin: "—",
    warehouseName: partial.warehouseName,
    roomName: partial.roomName || "غير محدد",
    bayName: partial.bayName || "غير محدد",
    columnName: partial.columnName || "عمود 1",
    shelfName: partial.shelfName || "غير محدد",
    qty: partial.qty,
    unit: "قطعة",
    minQty: 0,
    status: "in_stock",
  };
}

describe("manual product placement", () => {
  beforeEach(() => {
    localStorage.clear();
    saveCatalog([product()]);
    saveInventory([inv({ productCode: "WH-P1", qty: 100, warehouseName: "مخزن أ" })]);
  });

  it("splits quantity across two shelves and then leaves the pending list", () => {
    expect(catalogUnplacedQty(product())).toBe(100);
    expect(catalogProductsPendingPlacement().map((p) => p.id)).toEqual(["CAT-P1"]);

    const result = placeCatalogProduct(product(), [
      { warehouseName: "مخزن أ", roomName: "غرفة 1", bayName: "باكية 1", columnName: "عمود 1", shelfName: "A-01", qty: 50 },
      { warehouseName: "مخزن أ", roomName: "غرفة 1", bayName: "باكية 1", columnName: "عمود 1", shelfName: "A-02", qty: 50 },
    ]);

    expect(result.placed).toBe(100);
    expect(result.stillUnplaced).toBe(0);
    expect(sumInventoryQty("WH-P1", undefined, "مخزن أ")).toBe(100);
    expect(catalogUnplacedQty(product())).toBe(0);
    expect(catalogProductsPendingPlacement()).toEqual([]);
  });

  it("keeps leftover unplaced qty on the pending list", () => {
    placeCatalogProduct(product(), [
      { warehouseName: "مخزن أ", roomName: "غرفة 1", bayName: "باكية 1", columnName: "عمود 1", shelfName: "A-01", qty: 40 },
    ]);
    expect(catalogUnplacedQty(product())).toBe(60);
    expect(catalogProductsPendingPlacement()).toHaveLength(1);
  });

  it("matches warehouseSku leftover after a sku-only row was placed", () => {
    saveInventory([
      inv({ id: "ITM-1", productCode: "SKU-P1", qty: 40, warehouseName: "مخزن أ" }),
      inv({ id: "ITM-2", productCode: "WH-P1", qty: 60, warehouseName: "مخزن أ" }),
    ]);
    const result = placeCatalogProduct(product(), [
      { warehouseName: "مخزن ب", roomName: "غرفة 2", bayName: "باكية 2", columnName: "عمود 1", shelfName: "B-01", qty: 100 },
    ]);
    expect(result.stillUnplaced).toBe(0);
    expect(catalogProductsPendingPlacement()).toEqual([]);
  });

  it("does not keep a placed product just because pendingPlacement or openingQty remain", () => {
    saveInventory([
      inv({
        productCode: "WH-P1",
        qty: 100,
        warehouseName: "مخزن أ",
        roomName: "غرفة 1",
        bayName: "باكية 1",
        shelfName: "A-01",
      }),
    ]);
    saveCatalog([product({ pendingPlacement: true, openingQty: 100 })]);
    expect(catalogUnplacedQty(product({ pendingPlacement: true, openingQty: 100 }))).toBe(0);
    expect(catalogProductsPendingPlacement()).toEqual([]);
  });
});
