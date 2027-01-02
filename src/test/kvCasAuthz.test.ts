import { describe, expect, it } from "vitest";
import { jwtAllowsKvAccess } from "@/lib/employeeDeviceAccess";
import { isCheckoutProtectedKey } from "@/lib/kvCas";

describe("KV CAS client authorization contract", () => {
  it("matches RLS: admin/hr all keys, employee attendance only", () => {
    expect(jwtAllowsKvAccess({ app_role: "admin", storageKey: "erp_sales_invoice_rows_v1" })).toBe(true);
    expect(jwtAllowsKvAccess({ app_role: "hr", storageKey: "erp_inventory_v1" })).toBe(true);
    expect(jwtAllowsKvAccess({ app_role: "employee", storageKey: "erp_attendance_v2" })).toBe(true);
    expect(jwtAllowsKvAccess({ app_role: "employee", storageKey: "erp_inventory_v1" })).toBe(false);
    expect(jwtAllowsKvAccess({ app_role: "anon", storageKey: "erp_attendance_v2" })).toBe(false);
  });

  it("treats checkout stock and financial keys as admin/hr resources", () => {
    expect(isCheckoutProtectedKey("erp_inventory_v1")).toBe(true);
    expect(isCheckoutProtectedKey("erp_journal_entries_v3")).toBe(true);
    expect(jwtAllowsKvAccess({ app_role: "employee", storageKey: "erp_stock_movements_v1" })).toBe(false);
    expect(jwtAllowsKvAccess({ app_role: "employee", storageKey: "erp_pos_invoice_rows_v1" })).toBe(false);
  });
});
