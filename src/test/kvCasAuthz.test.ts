import { describe, expect, it } from "vitest";
import { jwtAllowsKvAccess } from "@/lib/employeeDeviceAccess";
import { isCheckoutProtectedKey, isKvCasUnavailableError, shouldUseLegacyKvWrite } from "@/lib/kvCas";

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

  it("falls back to legacy upsert when CAS is gated or the ERP JWT is missing", () => {
    expect(
      shouldUseLegacyKvWrite({ hasAccessToken: false, revisionColumnAvailable: true, casEnabled: true }),
    ).toBe(true);
    expect(
      shouldUseLegacyKvWrite({ hasAccessToken: true, revisionColumnAvailable: false, casEnabled: true }),
    ).toBe(true);
    expect(
      shouldUseLegacyKvWrite({ hasAccessToken: true, revisionColumnAvailable: true, casEnabled: false }),
    ).toBe(true);
    expect(
      shouldUseLegacyKvWrite({ hasAccessToken: true, revisionColumnAvailable: true, casEnabled: true }),
    ).toBe(false);
  });

  it("treats CAS auth and missing-function errors as unavailable, not fatal", () => {
    expect(isKvCasUnavailableError(new Error("erp_kv_cas_auth_required"))).toBe(true);
    expect(isKvCasUnavailableError({ code: "PGRST202", message: "Could not find the function" })).toBe(true);
    expect(isKvCasUnavailableError({ code: "42703", message: "column revision does not exist" })).toBe(true);
    expect(isKvCasUnavailableError(new Error("network down"))).toBe(false);
  });
});
