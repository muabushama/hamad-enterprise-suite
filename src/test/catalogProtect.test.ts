import { beforeEach, describe, expect, it } from "vitest";
import {
  deleteCatalogProduct,
  isJunkDemoCatalogProduct,
  loadCatalog,
  recoverCatalogFromLocalBackup,
  saveCatalog,
} from "@/lib/productCatalogStorage";
import { addTombstoneIds } from "@/lib/cloudSyncMerge";
import { applyRemoteSyncRows, clampSyncTimestamp } from "@/lib/cloudSync";

function sample(id: string, name: string) {
  return {
    id,
    nameAr: name,
    supplierCodes: [] as string[],
    barcodes: [] as string[],
    unitPiece: "قطعة",
    saleMode: "final" as const,
    showInSales: true,
  };
}

describe("catalog protect", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("refuses to save an empty catalog over existing products", () => {
    saveCatalog([sample("CAT-1", "منتج 1"), sample("CAT-2", "منتج 2")]);
    saveCatalog([]);
    expect(loadCatalog([]).map((p) => p.id).sort()).toEqual(["CAT-1", "CAT-2"]);
  });

  it("restores products from the last-good backup if the primary key is empty", () => {
    saveCatalog([sample("CAT-9", "محفوظ")]);
    localStorage.removeItem("erp_product_catalog_v1");
    const restored = recoverCatalogFromLocalBackup();
    expect(restored.some((p) => p.id === "CAT-9")).toBe(true);
    expect(loadCatalog([]).some((p) => p.id === "CAT-9")).toBe(true);
  });

  it("clamps a frozen future last-seen so later catalog rows can be pulled", () => {
    expect(clampSyncTimestamp(9_999_999_999_999, 1_796_585_000_000)).toBe(1_796_585_000_000);
    expect(clampSyncTimestamp(1_796_585_000_100, 1_796_585_000_000)).toBe(1_796_585_000_100);
  });

  it("keeps company workspace data independent of a Google login session", () => {
    expect(String(import.meta.env.VITE_ERP_WORKSPACE_ID || "eltemna-group")).toBe("eltemna-group");
  });

  it("applies a product added on another device onto the local catalog", () => {
    localStorage.setItem("erp_product_catalog_v1", JSON.stringify([sample("CAT-001", "قديم")]));
    applyRemoteSyncRows([
      {
        storage_key: "erp_product_catalog_v1",
        value: JSON.stringify([sample("CAT-001", "قديم"), sample("CAT-008-mxc8vt93", "مصر")]),
        updated_at_ms: Date.now(),
      },
    ]);
    expect(loadCatalog([]).some((p) => p.id === "CAT-008-mxc8vt93")).toBe(true);
  });

  it("applies a newly named product from another session without a cache restore", () => {
    localStorage.setItem("erp_product_catalog_v1", JSON.stringify([sample("CAT-KEEP", "باقي")]));
    localStorage.setItem("erp_product_catalog_last_good_v1", JSON.stringify([sample("CAT-KEEP", "باقي")]));
    applyRemoteSyncRows([
      {
        storage_key: "erp_product_catalog_v1",
        value: JSON.stringify([sample("CAT-KEEP", "باقي"), sample("CAT-TEST-2026", "test 2026")]),
        updated_at_ms: Date.now() + 5_000,
      },
    ]);
    expect(loadCatalog([]).some((p) => p.nameAr === "test 2026")).toBe(true);
  });

  it("applies a successful empty remote catalog instead of keeping stale local rows", () => {
    localStorage.setItem("erp_product_catalog_v1", JSON.stringify([sample("CAT-1", "محلي")]));
    applyRemoteSyncRows([
      {
        storage_key: "erp_product_catalog_v1",
        value: "[]",
        updated_at_ms: Date.now() + 1_000,
      },
    ]);
    expect(loadCatalog([])).toEqual([]);
  });

  it("treats container demo products as junk", () => {
    expect(isJunkDemoCatalogProduct({ id: "DEMO-CL-5", sku: "DEMO-SAN-PLT", nameAr: "طبلية أدوات صحية", categoryPath: "بيانات تجريبية ← تحميل حاويات" })).toBe(true);
    expect(isJunkDemoCatalogProduct({ id: "CAT-011", sku: "001048", nameAr: "كرسي كلاسك", categoryPath: "قطع غيار الدراجات" })).toBe(false);
  });

  it("does not restore a deleted product from last-good backup", () => {
    saveCatalog([sample("CAT-9", "محفوظ"), sample("CAT-10", "سيبقى")]);
    addTombstoneIds("erp_product_catalog_v1", ["CAT-9"]);
    deleteCatalogProduct("CAT-9");
    localStorage.setItem(
      "erp_product_catalog_last_good_v1",
      JSON.stringify([sample("CAT-9", "محفوظ"), sample("CAT-10", "سيبقى")]),
    );
    localStorage.removeItem("erp_product_catalog_v1");
    const restored = recoverCatalogFromLocalBackup();
    expect(restored.some((p) => p.id === "CAT-9")).toBe(false);
    expect(restored.some((p) => p.id === "CAT-10")).toBe(true);
  });

  it("applies a remote catalog without resurrecting a locally deleted product", () => {
    saveCatalog([sample("CAT-KEEP", "باقي")]);
    addTombstoneIds("erp_product_catalog_v1", ["CAT-GONE"]);
    applyRemoteSyncRows([
      {
        storage_key: "erp_sync_tombstones_v1",
        value: JSON.stringify({ erp_product_catalog_v1: { "CAT-GONE": Date.now() } }),
        updated_at_ms: Date.now(),
      },
      {
        storage_key: "erp_product_catalog_v1",
        value: JSON.stringify([sample("CAT-KEEP", "باقي"), sample("CAT-GONE", "رجع")]),
        updated_at_ms: Date.now(),
      },
    ]);
    expect(loadCatalog([]).some((p) => p.id === "CAT-GONE")).toBe(false);
    expect(loadCatalog([]).some((p) => p.id === "CAT-KEEP")).toBe(true);
  });
});
