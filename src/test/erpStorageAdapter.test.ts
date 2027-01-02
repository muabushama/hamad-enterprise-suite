import { beforeEach, describe, expect, it } from "vitest";
import {
  applyRemoteSyncRows,
  installStorageCloudBridge,
} from "@/lib/cloudSync";
import { clearCommittedCache, peekCommitted } from "@/lib/erpCommittedCache";
import { isBrowserPersistKey, isBusinessDatasetKey } from "@/lib/erpStorage";

const CATALOG = "erp_product_catalog_v1";
const INVOICES = "erp_sales_invoice_rows_v1";
const OUTBOX = "erp_cloud_sync_outbox_v1";
const AUTH = "erp_access_jwt";

function diskHas(key: string) {
  for (let i = 0; i < localStorage.length; i += 1) {
    if (localStorage.key(i) === key) return true;
  }
  return false;
}

describe("erp storage adapter", () => {
  beforeEach(() => {
    clearCommittedCache();
    localStorage.clear();
    installStorageCloudBridge();
  });

  it("classifies datasets vs persist keys", () => {
    expect(isBusinessDatasetKey(CATALOG)).toBe(true);
    expect(isBusinessDatasetKey(INVOICES)).toBe(true);
    expect(isBusinessDatasetKey(OUTBOX)).toBe(false);
    expect(isBrowserPersistKey(OUTBOX)).toBe(true);
    expect(isBrowserPersistKey(AUTH)).toBe(true);
    expect(isBusinessDatasetKey("erp_sales_stock_holds_v1")).toBe(true);
    expect(isBrowserPersistKey("erp_sales_stock_holds_v1")).toBe(false);
    expect(isBrowserPersistKey("erp_sync_tombstones_v1")).toBe(true);
    expect(isBusinessDatasetKey("erp_payroll_sheet_layout_v1")).toBe(true);
    expect(isBrowserPersistKey("erp_payroll_sheet_layout_v1")).toBe(false);
    expect(isBrowserPersistKey("erp_products_all_view_v1")).toBe(true);
    expect(isBrowserPersistKey("erp_accounts_schema")).toBe(true);
  });

  it("keeps business datasets in memory and out of localStorage", () => {
    localStorage.setItem(CATALOG, JSON.stringify([{ id: "CAT-1", nameAr: "منتج" }]));
    expect(peekCommitted(CATALOG)).toContain("CAT-1");
    expect(localStorage.getItem(CATALOG)).toContain("CAT-1");
    expect(diskHas(CATALOG)).toBe(false);
  });

  it("still persists auth, outbox and drafts", () => {
    localStorage.setItem(AUTH, "token");
    localStorage.setItem(OUTBOX, JSON.stringify({}));
    localStorage.setItem("erp_sales_stock_holds_v1", JSON.stringify([{ id: "H1" }]));
    expect(Storage.prototype.getItem.call(localStorage, AUTH)).toBe("token");
    expect(Storage.prototype.getItem.call(localStorage, OUTBOX)).toContain("{}");
    expect(Storage.prototype.getItem.call(localStorage, "erp_sales_stock_holds_v1")).toContain("H1");
  });

  it("does not let an empty local snapshot hide server history", () => {
    Storage.prototype.setItem.call(localStorage, CATALOG, "[]");
    applyRemoteSyncRows([
      {
        storage_key: CATALOG,
        value: JSON.stringify([{ id: "CAT-HIST", nameAr: "تاريخي" }]),
        updated_at_ms: Date.now(),
      },
    ]);
    expect(JSON.parse(localStorage.getItem(CATALOG) || "[]")[0].id).toBe("CAT-HIST");
    expect(diskHas(CATALOG)).toBe(false);
  });

  it("does not let an empty outbox mutation block a populated remote key", () => {
    localStorage.setItem(
      OUTBOX,
      JSON.stringify({
        [INVOICES]: { kind: "set", value: "[]", updated_at_ms: Date.now() + 5_000 },
      }),
    );
    applyRemoteSyncRows([
      {
        storage_key: INVOICES,
        value: JSON.stringify([{ id: "INV-HIST", customer: "قديم" }]),
        updated_at_ms: Date.now(),
      },
    ]);
    expect(JSON.parse(localStorage.getItem(INVOICES) || "[]")[0].id).toBe("INV-HIST");
  });

  it("does not strip server rows using local-only tombstones", () => {
    localStorage.setItem(
      "erp_sync_tombstones_v1",
      JSON.stringify({ [INVOICES]: { "INV-KEEP": Date.now() } }),
    );
    applyRemoteSyncRows([
      {
        storage_key: INVOICES,
        value: JSON.stringify([{ id: "INV-KEEP", customer: "من السحابة" }]),
        updated_at_ms: Date.now(),
      },
    ]);
    expect(JSON.parse(localStorage.getItem(INVOICES) || "[]")[0].id).toBe("INV-KEEP");
  });
});
