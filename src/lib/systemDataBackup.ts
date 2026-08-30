import type { Account } from "@/lib/accounts";
import { chartOfAccountsSeed } from "@/lib/chartOfAccounts";
export const SYSTEM_DATA_WIPED_KEY = "erp_system_data_wiped";
export const SYSTEM_DATA_WIPE_PASSWORD = "P@ss4417";
const ACCOUNTS_KEY = "erp_accounts_v3";
const ACCOUNTS_SCHEMA_KEY = "erp_accounts_schema";
const ACCOUNTS_SCHEMA_VERSION = "numeric-v6";
/** مفاتيح لا تُمسح أبداً عند مسح بيانات التشغيل — شجرة الحسابات فقط */
const PRESERVED_WIPE_KEYS = new Set([ACCOUNTS_KEY, ACCOUNTS_SCHEMA_KEY]);

type BackupPayload = {
  app: "hamad-enterprise-suite";
  version: 1;
  exportedAt: string;
  data: Record<string, string>;
};

const EMPTY_ARRAY_KEYS = [
  "erp_journal_entries_v3",
  "erp_accounting_closings_v1",
  "erp_accounting_audit_v1",
  "erp_treasury_transactions_v1",
  "erp_expenses_v1",
  "erp_customers_v1",
  "erp_suppliers_v1",
  "erp_sales_groups_v1",
  "erp_sales_groups_v2",
  "erp_activity_branches_v1",
  "erp_hr_leave_types_v1",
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
  "erp_product_brands_v1",
  "erp_categories_tree_v1",
  "erp_warehouses_structure_v1",
  "erp_serials_v1",
  "erp_receipts_v1",
  "erp_dispatch_v1",
  "erp_transfers_v1",
  "erp_employees_v1",
  "erp_attendance_v2",
  "erp_leaves_v1",
  "erp_payroll_v1",
  "erp_payroll_islam_settings_v1",
  "erp_payroll_commission_v1",
  "erp_payroll_commission_v2",
  "erp_payroll_annual_incentives_v1",
  "erp_payroll_annual_incentives_v2",
  "erp_payroll_annual_pool_v1",
  "erp_payroll_runs_v1",
  "erp_payroll_custom_items_v1",
  "erp_payroll_debts_v1",
  "erp_hr_tasks_v1",
  "erp_departments_v1",
  "erp_hr_shifts_v1",
  "erp_hr_work_locations_v1",
  "erp_hr_staff_accounts_v1",
  "erp_maintenance_jobs_v2",
  "erp_legal_cases_v2",
  "erp_suggestions_v1",
  "erp_contracts_v1",
  "erp_complaints_v1",
  "erp_notifications_v1",
  "erp_employee_chat_v1",
  "erp_performance_adjustments_v1",
  "erp_contract_renewal_alerts_sent",
  "erp_assets_v1",
  "erp_real_estate_v1",
  "erp_maintenance_v1",
  "erp_hr_policy_v1",
  "erp_demo_session",
];

function readSavedChart(): Account[] | null {
  try {
    const raw = localStorage.getItem(ACCOUNTS_KEY);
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

export function wipeAllSystemData(password: string) {
  if (password !== SYSTEM_DATA_WIPE_PASSWORD) {
    throw new Error("كلمة مرور مسح البيانات غير صحيحة");
  }

  const savedChart = readSavedChart();
  collectErpKeysToWipe().forEach((key) => localStorage.removeItem(key));

  EMPTY_ARRAY_KEYS.forEach((key) => localStorage.setItem(key, "[]"));

  // شجرة الحسابات تبقى موجودة (هيكل الحسابات فقط) — بدون قيود أو فواتير أو أرصدة افتتاحية.
  localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(chartAfterWipe(savedChart)));
  localStorage.setItem(ACCOUNTS_SCHEMA_KEY, ACCOUNTS_SCHEMA_VERSION);
  localStorage.setItem("erp_accounting_schema_version", ACCOUNTS_SCHEMA_VERSION);
  localStorage.setItem("erp_demo_data_cleared", "true");
  localStorage.setItem(SYSTEM_DATA_WIPED_KEY, "true");

  /* Cloud copy is never wiped — next load restores from cloud */
}
