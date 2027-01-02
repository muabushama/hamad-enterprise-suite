import type { Account } from "@/lib/accounts";
import { chartOfAccountsSeed } from "@/lib/chartOfAccounts";
import { readBusinessRaw, writeBusinessRaw } from "@/lib/erpStore";

export const SYSTEM_DATA_WIPED_KEY = "erp_system_data_wiped";
export const CLIENT_READY_KEY = "erp_client_ready_v2";
const ACCOUNTS_KEY = "erp_accounts_v3";
const ACCOUNTS_SCHEMA_KEY = "erp_accounts_schema";
const ACCOUNTS_SCHEMA_VERSION = "numeric-v6";
const PAYROLL_SETTINGS_KEY = "erp_payroll_islam_settings_v1";
const CONTAINER_TYPES_KEY = "erp_container_types_v1";

/** إعدادات وهيكل يبقى بعد المسح — مش بيانات تشغيل */
const PRESERVED_WIPE_KEYS = new Set([
  ACCOUNTS_KEY,
  ACCOUNTS_SCHEMA_KEY,
  "erp_accounting_schema_version",
  PAYROLL_SETTINGS_KEY,
  CONTAINER_TYPES_KEY,
  "erp_hr_kpi_settings_v1",
  "erp_ai_learning_v1",
  "erp_ai_provider_status_v1",
  "erp_company_profile_v1",
  "erp_accounting_governance_v2",
  "erp_sales_settings_v1",
  "erp_origin_countries_v2",
  "erp_origin_countries_v1",
  "erp_origin_countries_v1_migrated",
  CLIENT_READY_KEY,
  SYSTEM_DATA_WIPED_KEY,
  "erp_demo_data_cleared",
  "theme",
  "erp_hr_reset_v20261001",
  "erp_hr_reset_v20261002",
  "erp_hr_reset_push_v20261002",
  "erp_hr_reset_at_ms",
  "erp_products_reset_v20261007",
  "erp_products_reset_push_v20261007",
]);

export function isPreservedWipeKey(key: string): boolean {
  return PRESERVED_WIPE_KEYS.has(key);
}

type BackupPayload = {
  app: "hamad-enterprise-suite";
  version: 1;
  exportedAt: string;
  data: Record<string, string>;
};

export const EMPTY_ARRAY_KEYS = [
  "erp_journal_entries_v3",
  "erp_accounting_closings_v1",
  "erp_accounting_audit_v1",
  "erp_ops_audit_v1",
  "erp_treasury_transactions_v1",
  "erp_expenses_v1",
  "erp_customers_v1",
  "erp_suppliers_v1",
  "erp_sales_groups_v1",
  "erp_sales_groups_v2",
  "erp_activity_branches_v1",
  "erp_hr_leave_types_v1",
  "erp_hr_time_allowance_v1",
  "erp_sales_invoice_rows_v1",
  "erp_pending_sales_v1",
  "erp_sales_returns_rows_v1",
  "erp_quotes_v1",
  "erp_installments_v1",
  "erp_checks_v1",
  "erp_sales_invoices_v1",
  "erp_purchase_invoice_rows_v1",
  "erp_purchase_returns_rows_v1",
  "erp_purchase_invoices_v1",
  "erp_shipments_v1",
  "erp_lcs_v1",
  "erp_customs_v1",
  "erp_currency_rates_v1",
  "erp_landed_cost_calcs_v1",
  "erp_sales_returns_v1",
  "erp_stock_movements_v1",
  "erp_inventory_v1",
  "erp_product_catalog_v1",
  "erp_product_units_v1",
  "erp_side_kinds_v1",
  "erp_product_brands_v1",
  "erp_categories_tree_v1",
  "erp_warehouses_structure_v1",
  "erp_serials_v1",
  "erp_receipts_v1",
  "erp_goods_receipts_v1",
  "erp_dispatch_v1",
  "erp_transfers_v1",
  "erp_employees_v1",
  "erp_portal_logins_v1",
  "erp_attendance_v2",
  "erp_attendance_presence_v1",
  "erp_leaves_v1",
  "erp_payroll_v1",
  "erp_payroll_commission_v1",
  "erp_payroll_commission_v2",
  "erp_payroll_annual_incentives_v1",
  "erp_payroll_annual_incentives_v2",
  "erp_payroll_annual_pool_v1",
  "erp_payroll_runs_v1",
  "erp_payroll_sheet_layout_v1",
  "erp_payroll_sheet_removed_v1",
  "erp_payroll_custom_items_v1",
  "erp_payroll_debts_v1",
  "erp_payroll_advance_requests_v1",
  "erp_google_payroll_v1",
  "erp_google_payroll_settings_v1",
  "erp_google_payroll_audit_v1",
  "erp_google_payroll_snapshots_v1",
  "erp_google_payroll_live_v1",
  "erp_hr_tasks_v1",
  "erp_hr_task_categories_v1",
  "erp_departments_v1",
  "erp_hr_shifts_v1",
  "erp_hr_work_locations_v1",
  "erp_hr_staff_accounts_v1",
  "erp_promissory_notes_v1",
  "erp_payment_plans_v1",
  "erp_pos_invoice_rows_v1",
  "erp_pos_discount_requests_v1",
  "erp_customer_suppliers_v1",
  "erp_supplier_groups_v1",
  "erp_sales_stock_holds_v1",
  "erp_container_plans_v1",
  "erp_container_shipments_v1",
  "erp_payroll_demo_bundle_v1",
  "erp_categories_tree_v2",
  "erp_product_brands_v2",
  "erp_warehouse_layouts_v1",
  "erp_product_locations_v1",
  "erp_location_history_v1",
  "erp_slotting_plans_v1",
  "erp_slotting_rules_v1",
  "erp_maintenance_jobs_v2",
  "erp_legal_cases_v2",
  "erp_suggestions_v1",
  "erp_contracts_v1",
  "erp_complaints_v1",
  "erp_notifications_v1",
  "erp_employee_chat_v1",
  "erp_performance_adjustments_v1",
  "erp_hr_kpi_reviews_v1",
  "erp_contract_renewal_alerts_sent",
  "erp_assets_v1",
  "erp_real_estate_v1",
  "erp_maintenance_v1",
  "erp_hr_policy_v1",
  "erp_demo_session",
];

function readSavedChart(): Account[] | null {
  try {
    const raw = readBusinessRaw(ACCOUNTS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Account[];
    if (!Array.isArray(parsed) || parsed.length === 0 || parsed.some((a) => a.code.includes("."))) return null;
    return parsed;
  } catch {
    return null;
  }
}

/** دمج الشجرة المحفوظة مع آخر نسخة نظام، مع تصفير أرصدة أول المدة فقط */
function chartAfterWipe(saved: Account[] | null): Account[] {
  const byCode = new Map<string, Account>();
  for (const seed of chartOfAccountsSeed) {
    byCode.set(seed.code, { ...seed, openingBalance: 0, balance: 0 });
  }
  if (saved) {
    for (const account of saved) {
      if (account.code.includes(".")) continue;
      const base = byCode.get(account.code);
      byCode.set(account.code, {
        ...(base ?? account),
        ...account,
        openingBalance: 0,
        balance: 0,
      });
    }
  }
  return Array.from(byCode.values()).sort((a, b) =>
    a.code.localeCompare(b.code, undefined, { numeric: true })
  );
}

function collectErpKeysToWipe(): string[] {
  const keys: string[] = [];
  for (let i = 0; i < localStorage.length; i += 1) {
    const key = localStorage.key(i);
    if (!key?.startsWith("erp_")) continue;
    if (PRESERVED_WIPE_KEYS.has(key)) continue;
    keys.push(key);
  }
  return keys;
}

export function isSystemDataWiped(): boolean {
  return localStorage.getItem(SYSTEM_DATA_WIPED_KEY) === "true";
}

export function isSeedDataDisabled(): boolean {
  return localStorage.getItem(SYSTEM_DATA_WIPED_KEY) === "true" || localStorage.getItem("erp_demo_data_cleared") === "true";
}

export function markSystemDataActive(): void {
  // لا نُلغِ علم المسح هنا — وإلا ترجع بيانات الـ Seed لأي مفتاح erp_* محذوف.
  // التخزينات تقرأ الصفوف المحفوظة حتى مع بقاء isSeedDataDisabled() = true.
}

/**
 * استعادة بيانات النظام الافتراضية (عملاء، موردين، مخازن، كتالوج…).
 * تزيل أعلام المسح والمفاتيح الفارغة `[]` حتى ترجع الـ Seed.
 */
export function restoreDefaultSeedData(): { clearedFlags: boolean; removedEmptyKeys: number } {
  const clearedFlags =
    localStorage.getItem(SYSTEM_DATA_WIPED_KEY) === "true" ||
    localStorage.getItem("erp_demo_data_cleared") === "true";

  localStorage.removeItem(SYSTEM_DATA_WIPED_KEY);
  localStorage.removeItem("erp_demo_data_cleared");

  const toRemove = new Set<string>();
  for (const key of EMPTY_ARRAY_KEYS) toRemove.add(key);

  for (let i = 0; i < localStorage.length; i += 1) {
    const key = localStorage.key(i);
    if (!key?.startsWith("erp_")) continue;
    if (PRESERVED_WIPE_KEYS.has(key)) continue;
    const value = localStorage.getItem(key);
    if (value === "[]" || value === "{}" || value === "null") {
      toRemove.add(key);
    }
  }

  // دول المنشأ تُعاد تثبيتها من القائمة الكاملة
  toRemove.add("erp_origin_countries_v1");
  toRemove.add("erp_origin_countries_v2");

  let removedEmptyKeys = 0;
  toRemove.forEach((key) => {
    if (PRESERVED_WIPE_KEYS.has(key)) return;
    localStorage.removeItem(key);
    removedEmptyKeys += 1;
  });

  return { clearedFlags, removedEmptyKeys };
}

export function exportSystemBackup(): BackupPayload {
  const data: Record<string, string> = {};
  for (let i = 0; i < localStorage.length; i += 1) {
    const key = localStorage.key(i);
    if (!key) continue;
    if (key.startsWith("erp_") || key === "theme") {
      const value = localStorage.getItem(key);
      if (value !== null) data[key] = value;
    }
  }
  return {
    app: "hamad-enterprise-suite",
    version: 1,
    exportedAt: new Date().toISOString(),
    data,
  };
}

export function downloadSystemBackup() {
  const payload = exportSystemBackup();
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `hamad-enterprise-backup-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function importSystemBackupFromText(text: string): BackupPayload {
  const parsed = JSON.parse(text) as BackupPayload;
  if (parsed?.app !== "hamad-enterprise-suite" || !parsed.data || typeof parsed.data !== "object") {
    throw new Error("ملف النسخة الاحتياطية غير صالح");
  }

  const keysToRemove: string[] = [];
  for (let i = 0; i < localStorage.length; i += 1) {
    const key = localStorage.key(i);
    if (key?.startsWith("erp_")) keysToRemove.push(key);
  }
  keysToRemove.forEach((key) => localStorage.removeItem(key));

  Object.entries(parsed.data).forEach(([key, value]) => {
    if (key.startsWith("erp_") || key === "theme") localStorage.setItem(key, value);
  });
  localStorage.removeItem(SYSTEM_DATA_WIPED_KEY);
  localStorage.removeItem("erp_demo_data_cleared");
  return parsed;
}

function persistPayrollSettingsIfMissing() {
  const raw = readBusinessRaw(PAYROLL_SETTINGS_KEY);
  if (raw && raw !== "[]" && raw !== "{}" && raw !== "null") return;
  localStorage.removeItem(PAYROLL_SETTINGS_KEY);
}

export function wipeAllSystemData() {
  const savedChart = readSavedChart();
  const savedPayrollSettings = readBusinessRaw(PAYROLL_SETTINGS_KEY);
  const savedContainerTypes = readBusinessRaw(CONTAINER_TYPES_KEY);

  collectErpKeysToWipe().forEach((key) => localStorage.removeItem(key));

  EMPTY_ARRAY_KEYS.forEach((key) => {
    if (PRESERVED_WIPE_KEYS.has(key)) return;
    localStorage.setItem(key, "[]");
  });

  void writeBusinessRaw(ACCOUNTS_KEY, JSON.stringify(chartAfterWipe(savedChart)));
  localStorage.setItem(ACCOUNTS_SCHEMA_KEY, ACCOUNTS_SCHEMA_VERSION);
  localStorage.setItem("erp_accounting_schema_version", ACCOUNTS_SCHEMA_VERSION);

  if (savedPayrollSettings && savedPayrollSettings !== "[]" && savedPayrollSettings !== "{}") {
    void writeBusinessRaw(PAYROLL_SETTINGS_KEY, savedPayrollSettings);
  } else {
    persistPayrollSettingsIfMissing();
  }
  if (savedContainerTypes && savedContainerTypes !== "[]" && savedContainerTypes !== "{}") {
    void writeBusinessRaw(CONTAINER_TYPES_KEY, savedContainerTypes);
  }

  localStorage.removeItem("erp_demo_data_enabled");
  localStorage.setItem("erp_demo_data_cleared", "true");
  localStorage.setItem(SYSTEM_DATA_WIPED_KEY, "true");
  localStorage.setItem(CLIENT_READY_KEY, "1");
}

/** إعدادات HR تفضل بعد تصفير التشغيل: معادلات الشيت، ربط Google، أنواع الإجازات، حسابات HR */
const HR_PRESERVED_KEYS = new Set([
  PAYROLL_SETTINGS_KEY,
  "erp_payroll_sheet_layout_v1",
  "erp_payroll_column_labels_v1",
  "erp_google_payroll_settings_v1",
  "erp_hr_kpi_settings_v1",
  "erp_hr_kpi_settings_v2",
  "erp_hr_leave_types_v1",
  "erp_hr_time_allowance_v1",
  "erp_hr_staff_accounts_v1",
  "erp_departments_v1",
  "erp_hr_task_categories_v1",
]);

export const HR_RESET_FLAG_KEY = "erp_hr_reset_v20261002";
export const HR_RESET_PUSH_KEY = "erp_hr_reset_push_v20261002";
export const HR_RESET_AT_KEY = "erp_hr_reset_at_ms";
export const GOOGLE_PAYROLL_RESET_FLAG_KEY = "erp_google_payroll_reset_v20261003";
export const GOOGLE_PAYROLL_RESET_PUSH_KEY = "erp_google_payroll_reset_push_v20261003";
export const GOOGLE_PAYROLL_CLEARED_KEY = "erp_google_payroll_cleared_v1";
export const GOOGLE_PAYROLL_WIPE_KEYS = [
  "erp_google_payroll_v1",
  "erp_google_payroll_audit_v1",
  "erp_google_payroll_snapshots_v1",
  "erp_google_payroll_live_v1",
];
export const PRODUCTS_RESET_FLAG_KEY = "erp_products_reset_v20261007";
export const PRODUCTS_RESET_PUSH_KEY = "erp_products_reset_push_v20261007";
export const PRODUCT_WIPE_KEYS = [
  "erp_product_catalog_v1",
  "erp_inventory_v1",
  "erp_stock_movements_v1",
  "erp_serials_v1",
  "erp_product_locations_v1",
  "erp_sales_stock_holds_v1",
  "erp_receipts_v1",
  "erp_goods_receipts_v1",
  "erp_transfers_v1",
];
export const PRODUCTS_OPERATIONAL_WIPED_EVENT = "erp-products-operational-wiped";
export const HR_OPERATIONAL_WIPED_EVENT = "erp-hr-operational-wiped";
const HR_SYNC_META_KEY = "erp_cloud_sync_meta_v1";

export function isHrResetDone() {
  return localStorage.getItem(HR_RESET_FLAG_KEY) === "1";
}

export function markHrResetDone() {
  localStorage.setItem(HR_RESET_FLAG_KEY, "1");
}

export function hrResetAtMs(): number {
  const ts = Number(localStorage.getItem(HR_RESET_AT_KEY) || 0);
  return Number.isFinite(ts) && ts > 0 ? ts : 0;
}

export function isHrResetPushPending() {
  return localStorage.getItem(HR_RESET_PUSH_KEY) === "pending";
}

export function isGooglePayrollResetDone() {
  return localStorage.getItem(GOOGLE_PAYROLL_RESET_FLAG_KEY) === "1";
}

export function isGooglePayrollResetPushPending() {
  return localStorage.getItem(GOOGLE_PAYROLL_RESET_PUSH_KEY) === "pending";
}

export function isProductsResetDone() {
  return localStorage.getItem(PRODUCTS_RESET_FLAG_KEY) === "1";
}

export function isProductsResetPushPending() {
  return localStorage.getItem(PRODUCTS_RESET_PUSH_KEY) === "pending";
}

export function isProductWipeKey(key: string) {
  const root = key.split("::")[0] || key;
  return PRODUCT_WIPE_KEYS.includes(root);
}

export function isGooglePayrollCleared() {
  return localStorage.getItem(GOOGLE_PAYROLL_CLEARED_KEY) === "1";
}

export function markGooglePayrollCleared() {
  if (typeof localStorage === "undefined") return;
  localStorage.setItem(GOOGLE_PAYROLL_CLEARED_KEY, "1");
}

export function clearGooglePayrollCleared() {
  if (typeof localStorage === "undefined") return;
  localStorage.removeItem(GOOGLE_PAYROLL_CLEARED_KEY);
}

export function isGooglePayrollWipeKey(key: string) {
  const root = key.split("::")[0] || key;
  return GOOGLE_PAYROLL_WIPE_KEYS.includes(root);
}

function bumpHrSyncMeta(keys: string[], ts = Date.now()) {
  try {
    const raw = localStorage.getItem(HR_SYNC_META_KEY);
    const meta = raw ? (JSON.parse(raw) as Record<string, number>) : {};
    for (const key of keys) meta[key] = ts;
    localStorage.setItem(HR_SYNC_META_KEY, JSON.stringify(meta));
  } catch {
    /* ignore */
  }
}

function clearHrTombstones(keys: string[]) {
  try {
    const raw = localStorage.getItem("erp_sync_tombstones_v1");
    if (!raw) return;
    const map = JSON.parse(raw) as Record<string, Record<string, number>>;
    let changed = false;
    for (const key of keys) {
      if (map[key]) {
        delete map[key];
        changed = true;
      }
    }
    if (changed) localStorage.setItem("erp_sync_tombstones_v1", JSON.stringify(map));
  } catch {
    /* ignore */
  }
}

/** مسح فوري قبل الرسم/السحب — العلم يتثبت قبل أي await عشان السحابة ما ترجّعش الصفوف */
export function applyMandatoryHrReset(): boolean {
  if (typeof localStorage === "undefined") return false;
  if (isHrResetDone()) {
    if (!localStorage.getItem(HR_RESET_AT_KEY)) localStorage.setItem(HR_RESET_AT_KEY, String(Date.now()));
    return false;
  }
  const wiped = wipeHrOperationalData();
  const ts = Date.now();
  localStorage.setItem(HR_RESET_AT_KEY, String(ts));
  clearHrTombstones(wiped);
  bumpHrSyncMeta(wiped, ts);
  markHrResetDone();
  localStorage.setItem(HR_RESET_PUSH_KEY, "pending");
  return true;
}

/** يصفّر كشف رفع شيت المرتبات مرة واحدة — ربط Google يفضل */
export function applyMandatoryGooglePayrollReset(): boolean {
  if (typeof localStorage === "undefined") return false;
  if (isGooglePayrollResetDone()) return false;
  const ts = Date.now();
  for (const key of GOOGLE_PAYROLL_WIPE_KEYS) {
    localStorage.setItem(key, emptyValueForKey(key, localStorage.getItem(key)));
  }
  clearHrTombstones(GOOGLE_PAYROLL_WIPE_KEYS);
  bumpHrSyncMeta(GOOGLE_PAYROLL_WIPE_KEYS, ts);
  localStorage.setItem(GOOGLE_PAYROLL_RESET_FLAG_KEY, "1");
  localStorage.setItem(GOOGLE_PAYROLL_RESET_PUSH_KEY, "pending");
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("erp-google-payroll-changed"));
  }
  return true;
}

const HR_WIPE_KNOWN_KEYS = [
  "erp_employees_v1",
  "erp_portal_logins_v1",
  "erp_attendance_v2",
  "erp_attendance_presence_v1",
  "erp_leaves_v1",
  "erp_payroll_v1",
  "erp_payroll_commission_v1",
  "erp_payroll_commission_v2",
  "erp_payroll_annual_incentives_v1",
  "erp_payroll_annual_incentives_v2",
  "erp_payroll_annual_pool_v1",
  "erp_payroll_runs_v1",
  "erp_payroll_sheet_removed_v1",
  "erp_payroll_custom_items_v1",
  "erp_payroll_debts_v1",
  "erp_payroll_advance_requests_v1",
  "erp_payroll_live_employees_v1",
  "erp_payroll_sync_log_v1",
  "erp_google_payroll_v1",
  "erp_google_payroll_audit_v1",
  "erp_google_payroll_snapshots_v1",
  "erp_google_payroll_live_v1",
  "erp_hr_tasks_v1",
  "erp_hr_shifts_v1",
  "erp_hr_work_locations_v1",
  "erp_employee_chat_v1",
  "erp_performance_adjustments_v1",
  "erp_hr_kpi_reviews_v1",
  "erp_hr_policy_v1",
  "erp_contract_renewal_alerts_sent",
  "erp_payroll_demo_bundle_v1",
];

export function isHrOperationalKey(key: string): boolean {
  if (!key.startsWith("erp_") || HR_PRESERVED_KEYS.has(key) || PRESERVED_WIPE_KEYS.has(key)) return false;
  return (
    key.startsWith("erp_employees") ||
    key.startsWith("erp_portal_logins") ||
    key.startsWith("erp_attendance") ||
    key === "erp_leaves_v1" ||
    key.startsWith("erp_payroll") ||
    key.startsWith("erp_google_payroll") ||
    key.startsWith("erp_hr_tasks") ||
    key.startsWith("erp_hr_shifts") ||
    key.startsWith("erp_hr_work_locations") ||
    key.startsWith("erp_employee_chat") ||
    key.startsWith("erp_performance") ||
    key.startsWith("erp_hr_kpi_reviews") ||
    key.startsWith("erp_hr_policy") ||
    key.startsWith("erp_contract_renewal")
  );
}

function emptyValueForKey(key: string, previous?: string | null): string {
  if (previous?.trim().startsWith("{")) return "{}";
  if (
    key.includes("_runs_") ||
    key.endsWith("_live_v1") ||
    key.endsWith("_removed_v1") ||
    key.endsWith("_pool_v1") ||
    key === "erp_google_payroll_v1" ||
    key === "erp_payroll_live_employees_v1"
  ) {
    return "{}";
  }
  return "[]";
}

export function listHrWipeKeys(): string[] {
  const keys = new Set(HR_WIPE_KNOWN_KEYS);
  for (let i = 0; i < localStorage.length; i += 1) {
    const key = localStorage.key(i);
    if (key && isHrOperationalKey(key)) keys.add(key);
  }
  return [...keys].filter((key) => !HR_PRESERVED_KEYS.has(key));
}

/**
 * يصفّر موظفين/حضور/إجازات/مرتبات 1 و2 للتجربة من صفر.
 * يفضل معادلات الشيت وربط Google وحسابات HR وأقسام الشركة.
 */
export function wipeHrOperationalData(): string[] {
  const wiped = listHrWipeKeys();
  for (const key of wiped) {
    localStorage.setItem(key, emptyValueForKey(key, localStorage.getItem(key)));
  }
  localStorage.removeItem("erp_payroll_demo_bundle_v1");
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("erp-payroll-changed"));
    window.dispatchEvent(new Event("erp-google-payroll-changed"));
    window.dispatchEvent(new Event(HR_OPERATIONAL_WIPED_EVENT));
  }
  return wiped;
}

/** أول تشغيل بعد التسليم: يفضي بيانات التشغيل مرة واحدة ويترك الشجرة والـ AI ومعادلات المرتبات */
export function ensureFreshClientData(): boolean {
  try {
    if (localStorage.getItem(CLIENT_READY_KEY) === "1") return false;
    wipeAllSystemData();
    return true;
  } catch {
    return false;
  }
}
