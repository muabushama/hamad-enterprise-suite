import { describe, expect, it } from "vitest";
import { applyTombstonesToValue, diffRemovedItemIds, mergeSyncValues, mergeTombstoneMaps, parseTombstoneMap, PAYROLL_SHEET_REMOVED_SYNC_KEY, prepareStoredArrayValue, stampChangedArrayItems } from "@/lib/cloudSyncMerge";
import { loadSalesInvoiceRows } from "@/lib/salesInvoicesStorage";
import { GOOGLE_PAYROLL_CLEARED_KEY, HR_RESET_FLAG_KEY, HR_RESET_PUSH_KEY } from "@/lib/systemDataBackup";

const INVOICES = "erp_sales_invoice_rows_v1";

function invoice(id: string, extra?: Record<string, unknown>) {
  return { id, customer: extra?.customer ?? "عميل", amount: extra?.amount ?? "10" };
}

describe("cloud sync merge + tombstones", () => {
  it("keeps a product added on the other device even if local catalog is preferred", () => {
    const catalog = "erp_product_catalog_v1";
    const local = JSON.stringify([{ id: "CAT-001", nameAr: "قديم", updatedAtMs: 900 }]);
    const cloud = JSON.stringify([
      { id: "CAT-001", nameAr: "قديم", updatedAtMs: 100 },
      { id: "CAT-008", nameAr: "مصر", updatedAtMs: 800 },
    ]);
    const merged = JSON.parse(mergeSyncValues(local, cloud, catalog, {}, "left") || "[]");
    const ids = merged.map((row: { id: string }) => row.id).sort();
    expect(ids).toEqual(["CAT-001", "CAT-008"]);
  });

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

  it("keeps empty local HR lists instead of merging old cloud payroll runs", () => {
    localStorage.removeItem(HR_RESET_FLAG_KEY);
    localStorage.removeItem(HR_RESET_PUSH_KEY);
    const cloudRuns = JSON.stringify({
      "2026-01": { periodKey: "2026-01", status: "paid", rows: [{ id: "old" }], audit: [] },
    });
    expect(mergeSyncValues("{}", cloudRuns, "erp_payroll_runs_v1", {}, "left")).toBe("{}");
    const keptEmployees = JSON.parse(
      mergeSyncValues("[]", JSON.stringify([{ id: "EMP-OLD" }]), "erp_employees_v1", {}, "left") || "[]",
    );
    expect(keptEmployees.some((row: { id: string }) => row.id === "EMP-OLD")).toBe(true);
    localStorage.setItem(HR_RESET_PUSH_KEY, "pending");
    expect(mergeSyncValues("{}", cloudRuns, "erp_payroll_runs_v1", {}, "right")).toBe("{}");
    expect(mergeSyncValues("[]", JSON.stringify([{ id: "EMP-OLD" }]), "erp_employees_v1", {}, "right")).toBe("[]");
    localStorage.setItem(HR_RESET_PUSH_KEY, "done");
    const afterPush = JSON.parse(
      mergeSyncValues("[]", JSON.stringify([{ id: "EMP-NEW", name: "موظف جديد" }]), "erp_employees_v1", {}, "right") || "[]",
    );
    expect(afterPush.some((row: { id: string }) => row.id === "EMP-NEW")).toBe(true);
    localStorage.removeItem(HR_RESET_FLAG_KEY);
    localStorage.removeItem(HR_RESET_PUSH_KEY);
  });

  it("takes cloud employees on a fresh browser instead of keeping an empty local list", () => {
    localStorage.removeItem(HR_RESET_FLAG_KEY);
    localStorage.removeItem(HR_RESET_PUSH_KEY);
    const cloud = JSON.stringify([{ id: "EMP-020", name: "امل تجربي" }]);
    const merged = JSON.parse(mergeSyncValues("[]", cloud, "erp_employees_v1", {}, "right") || "[]");
    expect(merged.some((row: { id: string }) => row.id === "EMP-020")).toBe(true);
    const newerLocalMeta = JSON.parse(mergeSyncValues("[]", cloud, "erp_employees_v1", {}, "left") || "[]");
    expect(newerLocalMeta.some((row: { id: string }) => row.id === "EMP-020")).toBe(true);
    localStorage.setItem(HR_RESET_PUSH_KEY, "pending");
    expect(mergeSyncValues("[]", cloud, "erp_employees_v1", {}, "right")).toBe("[]");
    expect(mergeSyncValues("[]", cloud, "erp_employees_v1", {}, "left")).toBe("[]");
    localStorage.removeItem(HR_RESET_PUSH_KEY);
  });

  it("keeps a recreated employee when its row is newer than the tombstone", () => {
    localStorage.removeItem("erp_hr_reset_at_ms");
    const kept = applyTombstonesToValue(
      "erp_employees_v1",
      JSON.stringify([{ id: "EMP-001", name: "موظف جديد", updatedAtMs: 4000 }]),
      { erp_employees_v1: { "EMP-001": 1500 } },
    );
    expect(JSON.parse(kept)[0].id).toBe("EMP-001");
    const dropped = applyTombstonesToValue(
      "erp_employees_v1",
      JSON.stringify([{ id: "EMP-001", name: "موظف قديم", updatedAtMs: 500 }]),
      { erp_employees_v1: { "EMP-001": 1500 } },
    );
    expect(JSON.parse(dropped)).toEqual([]);
  });

  it("does not drop a new employee that reuses a pre-reset tombstone id", () => {
    localStorage.setItem("erp_hr_reset_at_ms", "2000");
    const kept = applyTombstonesToValue(
      "erp_employees_v1",
      JSON.stringify([{ id: "EMP-001", name: "موظف جديد" }]),
      { erp_employees_v1: { "EMP-001": 500 } },
    );
    expect(JSON.parse(kept)[0].id).toBe("EMP-001");
    const prepared = prepareStoredArrayValue(
      "erp_employees_v1",
      "[]",
      JSON.stringify([{ id: "EMP-001", name: "موظف جديد" }]),
      { erp_employees_v1: { "EMP-001": 500 } },
      3000,
    );
    expect(JSON.parse(prepared.value)[0].id).toBe("EMP-001");
    localStorage.removeItem("erp_hr_reset_at_ms");
  });

  it("does not restore a wiped google payroll run from cloud after a few minutes", () => {
    localStorage.setItem(GOOGLE_PAYROLL_CLEARED_KEY, "1");
    localStorage.setItem("erp_google_payroll_wiped_sheets_v1", JSON.stringify(["OLD-SABKI-SHEET"]));
    localStorage.setItem(
      "erp_sync_tombstones_v1",
      JSON.stringify({ erp_employees_v1: { "EMP-001": Date.now() } }),
    );
    const local = JSON.stringify({
      "2026-10": { periodKey: "2026-10", status: "review", rows: [] },
    });
    const cloud = JSON.stringify({
      "2026-10": {
        periodKey: "2026-10",
        status: "review",
        spreadsheetId: "OLD-SABKI-SHEET",
        rows: [{ id: "EMP-001", employeeId: "EMP-001", name: "عبدالله السبكي", code: "0001" }],
      },
    });
    const merged = JSON.parse(mergeSyncValues(local, cloud, "erp_google_payroll_v1", {}, "right") || "{}");
    expect(merged["2026-10"]?.rows || []).toEqual([]);
    expect(merged["2026-10"]?.spreadsheetId).toBeUndefined();
    localStorage.removeItem(GOOGLE_PAYROLL_CLEARED_KEY);
    localStorage.removeItem("erp_google_payroll_wiped_sheets_v1");
    localStorage.removeItem("erp_sync_tombstones_v1");
  });

  it("keeps a new employee google row from cloud even if this device was cleared", () => {
    localStorage.setItem(GOOGLE_PAYROLL_CLEARED_KEY, "1");
    const local = JSON.stringify({
      "2026-10": { periodKey: "2026-10", status: "review", rows: [] },
    });
    const cloud = JSON.stringify({
      "2026-10": {
        periodKey: "2026-10",
        status: "review",
        rows: [{ id: "EMP-200", employeeId: "EMP-200", name: "تجربة تمنة", code: "0200" }],
      },
    });
    const merged = JSON.parse(mergeSyncValues(local, cloud, "erp_google_payroll_v1", {}, "right") || "{}");
    expect(merged["2026-10"]?.rows?.some((row: { id?: string }) => row.id === "EMP-200")).toBe(true);
    localStorage.removeItem(GOOGLE_PAYROLL_CLEARED_KEY);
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
