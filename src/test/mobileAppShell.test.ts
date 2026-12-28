import { describe, expect, it } from "vitest";
import { isMobileShellPath, setMobileHeavySync, shouldSyncKeyOnMobile } from "@/lib/mobileAppShell";

describe("temna mobile shell", () => {
  it("allows HR, invoices and product routes", () => {
    expect(isMobileShellPath("/hr/attendance")).toBe(true);
    expect(isMobileShellPath("/hr/tasks/abc")).toBe(true);
    expect(isMobileShellPath("/sales/invoices/new")).toBe(true);
    expect(isMobileShellPath("/products/new")).toBe(true);
    expect(isMobileShellPath("/warehouse/inventory")).toBe(true);
    expect(isMobileShellPath("/warehouse/slotting-setup")).toBe(true);
    expect(isMobileShellPath("/stocktake")).toBe(true);
    expect(isMobileShellPath("/containers")).toBe(false);
  });

  it("syncs catalog and attendance, not container layouts", () => {
    setMobileHeavySync(false);
    expect(shouldSyncKeyOnMobile("erp_attendance_v2")).toBe(true);
    expect(shouldSyncKeyOnMobile("erp_product_catalog_v1")).toBe(true);
    expect(shouldSyncKeyOnMobile("erp_sales_invoices_v1")).toBe(true);
    expect(shouldSyncKeyOnMobile("erp_sales_invoice_rows_v1")).toBe(true);
    expect(shouldSyncKeyOnMobile("erp_device_bind_enforce_v1")).toBe(true);
    expect(shouldSyncKeyOnMobile("erp_sync_tombstones_v1")).toBe(true);
    expect(shouldSyncKeyOnMobile("erp_warehouses_structure_v1")).toBe(true);
    expect(shouldSyncKeyOnMobile("erp_receipts_v1")).toBe(false);
    setMobileHeavySync(true);
    expect(shouldSyncKeyOnMobile("erp_receipts_v1")).toBe(true);
    setMobileHeavySync(false);
    expect(shouldSyncKeyOnMobile("erp_container_types_v1")).toBe(false);
    expect(shouldSyncKeyOnMobile("erp_google_payroll_snapshots_v1")).toBe(false);
  });
});
