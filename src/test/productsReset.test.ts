import { beforeEach, describe, expect, it } from "vitest";
import {
  DEFAULT_CATALOG,
  loadCatalog,
  purgeDefaultSeedCatalogFromStorage,
  saveCatalog,
  sanitizeCatalogStorageValue,
} from "@/lib/productCatalogStorage";
import { DEFAULT_INVENTORY, loadInventory, saveInventory } from "@/lib/inventoryStorage";
import { applyMandatoryProductsReset } from "@/lib/productsReset";
import { mergeSyncValues } from "@/lib/cloudSyncMerge";
import {
  PRODUCTS_RESET_FLAG_KEY,
  PRODUCTS_RESET_PUSH_KEY,
} from "@/lib/systemDataBackup";

describe("product catalog is empty until the client adds items", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("does not inject the demo catalog when storage is empty", () => {
    expect(loadCatalog(DEFAULT_CATALOG)).toEqual([]);
    expect(localStorage.getItem("erp_product_catalog_v1")).toBeNull();
  });

  it("does not inject demo warehouse stock when storage is empty", () => {
    expect(loadInventory(DEFAULT_INVENTORY)).toEqual([]);
    expect(localStorage.getItem("erp_inventory_v1")).toBeNull();
  });

  it("strips leftover demo catalog rows without touching real products", () => {
    saveCatalog([
      ...DEFAULT_CATALOG,
      {
        id: "CAT-200",
        nameAr: "صنف العميل",
        supplierCodes: [],
        barcodes: [],
        unitPiece: "قطعة",
        saleMode: "final",
        showInSales: true,
      },
    ]);
    expect(loadCatalog([]).map((p) => p.id)).toEqual(["CAT-200"]);
    expect(purgeDefaultSeedCatalogFromStorage()).toBe(false);
  });

  it("drops the demo catalog row from a cloud payload", () => {
    const sanitized = JSON.parse(
      sanitizeCatalogStorageValue(JSON.stringify([...DEFAULT_CATALOG, { id: "CAT-200", nameAr: "صنف العميل" }])),
    ) as Array<{ id: string }>;
    expect(sanitized.map((row) => row.id)).toEqual(["CAT-200"]);
  });
});

describe("one-time products reset", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("does not wipe products that the client already added", () => {
    saveCatalog([
      {
        id: "CAT-003",
        nameAr: "كوتش دراجه",
        supplierCodes: [],
        barcodes: [],
        unitPiece: "قطعة",
        saleMode: "final",
        showInSales: true,
      },
    ]);
    saveInventory([{ ...DEFAULT_INVENTORY[0], id: "mr1230001-WH", productCode: "MR1230001", name: "كوتش دراجه" }]);
    expect(applyMandatoryProductsReset()).toBe(false);
    expect(loadCatalog([]).map((p) => p.id)).toEqual(["CAT-003"]);
    expect(loadInventory([]).some((r) => r.productCode === "MR1230001")).toBe(true);
    expect(localStorage.getItem(PRODUCTS_RESET_FLAG_KEY)).toBe("1");
    expect(localStorage.getItem(PRODUCTS_RESET_PUSH_KEY)).toBe("done");
    expect(applyMandatoryProductsReset()).toBe(false);
  });

  it("merges cloud catalog into an empty local list instead of keeping empty", () => {
    localStorage.setItem(PRODUCTS_RESET_PUSH_KEY, "pending");
    const cloud = JSON.stringify([{ id: "CAT-003", nameAr: "كوتش دراجه" }]);
    const merged = JSON.parse(mergeSyncValues("[]", cloud, "erp_product_catalog_v1", {}, "right") || "[]");
    expect(merged.some((row: { id: string }) => row.id === "CAT-003")).toBe(true);
    const after = JSON.parse(mergeSyncValues("[]", JSON.stringify([{ id: "CAT-300", nameAr: "صنف جديد" }]), "erp_product_catalog_v1", {}, "right") || "[]");
    expect(after.some((row: { id: string }) => row.id === "CAT-300")).toBe(true);
  });
});
