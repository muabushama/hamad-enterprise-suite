import { describe, expect, it } from "vitest";
import {
  seedNamedPricesIfEmpty,
  withProductMultiPrices,
  upsertCatalogProduct,
  loadCatalog,
  type CatalogProduct,
  type NamedPrice,
} from "@/lib/productCatalogStorage";

function baseProduct(extra: Partial<CatalogProduct> = {}): CatalogProduct {
  return {
    id: "P-1",
    nameAr: "منتج",
    sku: "SKU-1",
    ...extra,
  } as CatalogProduct;
}

describe("product multi prices (مالتي) without wiping data", () => {
  it("seeds default lists only when empty", () => {
    const existing: NamedPrice[] = [
      { id: "NP-keep", label: "جملة", amount: 50, isDefault: true, description: "وصف" },
    ];
    expect(seedNamedPricesIfEmpty(existing, 9)).toEqual(existing);
    const seeded = seedNamedPricesIfEmpty([], 12);
    expect(seeded).toHaveLength(1);
    expect(seeded[0].label).toBe("افتراضي");
    expect(seeded[0].amount).toBe(12);
  });

  it("enables مالتي without dropping sale/purchase rows or colors", () => {
    const sale: NamedPrice[] = [
      { id: "S1", label: "قطاعي", amount: 100, isDefault: true, color: "أحمر" },
    ];
    const buy: NamedPrice[] = [{ id: "B1", label: "شراء", amount: 70, isDefault: true }];
    const p = withProductMultiPrices(
      baseProduct({
        defaultSalePrice: 20,
        salePrices: sale,
        purchasePrices: buy,
        multiColor: true,
        colorVariants: [
          {
            id: "CLR-1",
            name: "أحمر",
            sku: "R1",
            barcode: "123",
            salePrices: [{ id: "CS1", label: "جملة", amount: 90, isDefault: true }],
          },
        ],
      }),
      true,
    );
    expect(p.productType).toBe("variant");
    expect(p.multiSalePrices).toBe(true);
    expect(p.salePrices).toEqual(sale);
    expect(p.purchasePrices).toEqual(buy);
    expect(p.colorVariants?.[0].name).toBe("أحمر");
    expect(p.colorVariants?.[0].sku).toBe("R1");
    expect(p.colorVariants?.[0].salePrices?.[0].label).toBe("جملة");
    expect(p.colorVariants?.[0].multiSalePrices).toBe(true);
  });

  it("turning مالتي off keeps stored lists and colors", () => {
    const sale: NamedPrice[] = [{ id: "S1", label: "جملة", amount: 80, isDefault: true }];
    const off = withProductMultiPrices(
      baseProduct({
        productType: "variant",
        multiSalePrices: true,
        salePrices: sale,
        multiColor: true,
        colorVariants: [{ id: "CLR-1", name: "أزرق", sku: "B1" }],
      }),
      false,
    );
    expect(off.productType).toBe("single");
    expect(off.multiSalePrices).toBe(false);
    expect(off.salePrices).toEqual(sale);
    expect(off.colorVariants?.[0].name).toBe("أزرق");
    expect(off.multiColor).toBe(true);
  });

  it("upserts an existing catalog product by id", () => {
    localStorage.removeItem("erp_product_catalog_v1");
    upsertCatalogProduct(baseProduct({ id: "CAT-KEEP-1", nameAr: "أول", sku: "K1" }));
    upsertCatalogProduct(baseProduct({ id: "CAT-KEEP-1", nameAr: "بعد التعديل", sku: "K1", multiColor: true }));
    const rows = loadCatalog([]);
    const hit = rows.find((r) => r.id === "CAT-KEEP-1");
    expect(hit?.nameAr).toBe("بعد التعديل");
    expect(hit?.multiColor).toBe(true);
  });
});
