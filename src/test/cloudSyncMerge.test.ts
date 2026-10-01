import { describe, expect, it } from "vitest";
import {
  applyTombstonesToValue,
  diffRemovedItemIds,
  mergeSyncValues,
  mergeTombstoneMaps,
  parseTombstoneMap,
  PAYROLL_SHEET_REMOVED_SYNC_KEY,
  prepareStoredArrayValue,
  stampChangedArrayItems,
} from "@/lib/cloudSyncMerge";
import { loadSalesInvoiceRows } from "@/lib/salesInvoicesStorage";

const INVOICES = "erp_sales_invoice_rows_v1";

function invoice(id: string, extra?: Record<string, unknown>) {
  return { id, customer: extra?.customer ?? "عميل", amount: extra?.amount ?? "10" };
}

describe("cloud sync merge + tombstones", () => {
  it("keeps concurrent adds from two devices", () => {
    const local = JSON.stringify([invoice("INV-010")]);
    const cloud = JSON.stringify([invoice("INV-011")]);
    const merged = mergeSyncValues(local, cloud, INVOICES, {});
    const ids = JSON.parse(merged || "[]").map((row: { id: string }) => row.id);
    expect(ids.sort()).toEqual(["INV-010", "INV-011"]);
  });

  it("does not ignore an empty remote list", () => {
    const local = JSON.stringify([invoice("INV-010")]);
    const merged = mergeSyncValues(local, "[]", INVOICES, {
      [INVOICES]: { "INV-010": Date.now() },
    });
    expect(JSON.parse(merged || "[]")).toEqual([]);
  });

  it("strips a deleted invoice even if the other device still has it", () => {
    const local = JSON.stringify([invoice("INV-010"), invoice("INV-011")]);
    const cloud = JSON.stringify([invoice("INV-011")]);
    const tombstones = diffRemovedItemIds(INVOICES, local, cloud, 100);
    const merged = mergeSyncValues(local, cloud, INVOICES, tombstones);
    expect(JSON.parse(merged || "[]").map((row: { id: string }) => row.id)).toEqual(["INV-011"]);
  });

  it("blocks stale resurrection of a tombstoned id", () => {
    const stale = JSON.stringify([invoice("INV-010"), invoice("INV-011")]);
    const current = JSON.stringify([invoice("INV-011")]);
    const prepared = prepareStoredArrayValue(
      INVOICES,
      current,
      stale,
      { [INVOICES]: { "INV-010": 50 } },
      80
    );
    expect(JSON.parse(prepared.value).map((row: { id: string }) => row.id)).toEqual(["INV-011"]);
  });

  it("merges tombstone maps by max timestamp", () => {
    const merged = mergeTombstoneMaps(
      { [INVOICES]: { "INV-010": 10, "INV-012": 3 } },
      { [INVOICES]: { "INV-010": 8, "INV-011": 4 } }
    );
    expect(merged[INVOICES]).toEqual({ "INV-010": 10, "INV-012": 3, "INV-011": 4 });
  });

  it("applies tombstones to a stored array", () => {
    const raw = JSON.stringify([invoice("INV-010"), invoice("INV-011")]);
    const next = applyTombstonesToValue(INVOICES, raw, { [INVOICES]: { "INV-010": 1 } });
    expect(JSON.parse(next).map((row: { id: string }) => row.id)).toEqual(["INV-011"]);
  });

  it("parses nested tombstone JSON", () => {
    const parsed = parseTombstoneMap(JSON.stringify({ [INVOICES]: { "INV-010": 9 } }));
    expect(parsed[INVOICES]["INV-010"]).toBe(9);
  });

  it("unions extra payroll rows inside period run objects", () => {
    const local = JSON.stringify({
      "2026-09": { periodKey: "2026-09", status: "draft", rows: [{ id: "EMP-1", name: "أ" }, { id: "payrow_x", name: "جديد" }] },
    });
    const cloud = JSON.stringify({
      "2026-09": { periodKey: "2026-09", status: "draft", rows: [{ id: "EMP-1", name: "أ" }] },
    });
    const merged = JSON.parse(mergeSyncValues(local, cloud, "erp_payroll_runs_v1", {}) || "{}");
    const ids = merged["2026-09"].rows.map((row: { id: string }) => row.id);
    expect(ids).toContain("EMP-1");
    expect(ids).toContain("payrow_x");
  });

  it("does not resurrect restored payroll rows from an older cloud removed list", () => {
    const local = JSON.stringify({ "2026-02": ["EMP-KEEP"] });
    const cloud = JSON.stringify({ "2026-01": ["EMP-9", "EMP-10"], "2026-02": ["EMP-KEEP"] });
    const merged = JSON.parse(mergeSyncValues(local, cloud, PAYROLL_SHEET_REMOVED_SYNC_KEY, {}, "left") || "{}");
    expect(merged["2026-01"]).toBeUndefined();
    expect(merged["2026-02"]).toEqual(["EMP-KEEP"]);
  });

  it("keeps a newer local restore over an older cloud removed list", () => {
    const local = JSON.stringify({ updatedAtMs: 200, "2026-01": [] });
    const cloud = JSON.stringify({ updatedAtMs: 50, "2026-01": ["EMP-9", "EMP-10"] });
    const merged = JSON.parse(mergeSyncValues(local, cloud, PAYROLL_SHEET_REMOVED_SYNC_KEY, {}, "right") || "{}");
    expect(merged["2026-01"]).toEqual([]);
    expect(merged.updatedAtMs).toBe(200);
  });

  it("keeps a newer local product rename when cloud still has the old name", () => {
    const catalog = "erp_product_catalog_v1";
    const local = JSON.stringify([{ id: "P-1", nameAr: "اسم جديد", sku: "SKU-1", updatedAtMs: 200 }]);
    const cloud = JSON.stringify([{ id: "P-1", nameAr: "اسم قديم", sku: "SKU-1", updatedAtMs: 50 }]);
    const merged = JSON.parse(mergeSyncValues(local, cloud, catalog, {}) || "[]");
    expect(merged[0].nameAr).toBe("اسم جديد");
    expect(merged[0].updatedAtMs).toBe(200);
  });

  it("takes a newer remote product rename", () => {
    const catalog = "erp_product_catalog_v1";
    const local = JSON.stringify([{ id: "P-1", nameAr: "اسم قديم", sku: "SKU-1", updatedAtMs: 50 }]);
    const cloud = JSON.stringify([{ id: "P-1", nameAr: "اسم من جهاز آخر", sku: "SKU-1", updatedAtMs: 300 }]);
    const merged = JSON.parse(mergeSyncValues(local, cloud, catalog, {}) || "[]");
    expect(merged[0].nameAr).toBe("اسم من جهاز آخر");
  });

  it("does not let a later full-catalog push revert an earlier rename", () => {
    const catalog = "erp_product_catalog_v1";
    const local = JSON.stringify([
      { id: "P-1", nameAr: "اسم جديد", sku: "SKU-1", updatedAtMs: 200 },
      { id: "P-2", nameAr: "منتج ثابت", sku: "SKU-2" },
    ]);
    const cloud = JSON.stringify([
      { id: "P-1", nameAr: "اسم قديم", sku: "SKU-1" },
      { id: "P-2", nameAr: "منتج ثابت", sku: "SKU-2" },
      { id: "P-3", nameAr: "إضافة من جهاز آخر", sku: "SKU-3", updatedAtMs: 250 },
    ]);
    const merged = JSON.parse(mergeSyncValues(local, cloud, catalog, {}) || "[]");
    const byId = Object.fromEntries(merged.map((row: { id: string }) => [row.id, row]));
    expect(byId["P-1"].nameAr).toBe("اسم جديد");
    expect(byId["P-3"].nameAr).toBe("إضافة من جهاز آخر");
  });

  it("stamps only the product that actually changed", () => {
    const previous = JSON.stringify([
      { id: "P-1", nameAr: "قديم", sku: "SKU-1" },
      { id: "P-2", nameAr: "ثابت", sku: "SKU-2" },
    ]);
    const next = JSON.stringify([
      { id: "P-1", nameAr: "جديد", sku: "SKU-1" },
      { id: "P-2", nameAr: "ثابت", sku: "SKU-2" },
    ]);
    const stamped = JSON.parse(stampChangedArrayItems(previous, next, 12345));
    expect(stamped[0].nameAr).toBe("جديد");
    expect(stamped[0].updatedAtMs).toBe(12345);
    expect(stamped[1].updatedAtMs).toBeUndefined();
  });

  it("prefers local unstamped fields when the local write is newer", () => {
    const catalog = "erp_product_catalog_v1";
    const local = JSON.stringify([{ id: "P-1", nameAr: "تعديل محلي" }]);
    const cloud = JSON.stringify([{ id: "P-1", nameAr: "نسخة سحابة قديمة" }]);
    const merged = JSON.parse(mergeSyncValues(local, cloud, catalog, {}, "left") || "[]");
    expect(merged[0].nameAr).toBe("تعديل محلي");
  });
});

describe("sales invoice load does not persist demo seed", () => {
  it("returns empty without writing localStorage", () => {
    localStorage.removeItem("erp_sales_invoice_rows_v1");
    localStorage.removeItem("erp_system_data_wiped");
    localStorage.removeItem("erp_demo_data_cleared");
    const rows = loadSalesInvoiceRows();
    expect(rows).toEqual([]);
    expect(localStorage.getItem("erp_sales_invoice_rows_v1")).toBeNull();
  });
});
