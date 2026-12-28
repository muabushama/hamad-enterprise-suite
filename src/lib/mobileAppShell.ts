import { hasSecureDeviceBridge } from "@/lib/appDeviceBridge";

const MOBILE_QUERY = "temna";

/** تطبيق أندرويد WebView — مش متصفح سطح المكتب */
export function isTemnaMobileApp(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const params = new URLSearchParams(window.location.search);
    if ((params.get("app") || "").toLowerCase().includes(MOBILE_QUERY) || params.get("app") === "temna") {
      return true;
    }
  } catch {
    /* ignore */
  }
  if (hasSecureDeviceBridge()) return true;
  const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
  return /TemnaAndroid/i.test(ua);
}

/** صفحات التطبيق الخفيف: حضور، مهام، فواتير، منتجات */
export const MOBILE_SHELL_PATHS = [
  "/home",
  "/hr/attendance",
  "/hr/attendance/record",
  "/hr/attendance/today",
  "/hr/tasks",
  "/hr/task-categories",
  "/hr/employees",
  "/hr/leaves",
  "/hr/locations",
  "/hr/employees/shifts",
  "/hr/employees/departments",
  "/sales/invoices",
  "/purchases/invoices",
  "/products",
  "/products/all",
  "/products/new",
  "/products/categories",
  "/products/brands",
  "/products/units",
  "/parties/customers",
  "/parties/suppliers",
  "/warehouse",
  "/stocktake",
];

export function isMobileShellPath(pathname: string): boolean {
  return MOBILE_SHELL_PATHS.some(
    (p) => pathname === p || (p !== "/" && pathname.startsWith(p + "/")),
  );
}

const MOBILE_SYNC_PREFIXES = [
  "erp_attendance",
  "erp_employees",
  "erp_hr_",
  "erp_product",
  "erp_inventory",
  "erp_sales_invoice",
  "erp_sales_groups",
  "erp_sales_settings",
  "erp_sales_stock_holds",
  "erp_pending_sales",
  "erp_purchase",
  "erp_suppliers",
  "erp_customers",
  "erp_customer_suppliers",
  "erp_categories",
  "erp_origin_countries",
  "erp_device_bind",
  "erp_departments",
  "erp_warehouses",
  "erp_warehouse",
  "erp_activity_branches",
  "erp_leaves",
  "erp_company_profile",
  "erp_side_kinds",
  "erp_sync_tombstones",
  "erp_emp_device",
];

/** سجلات مخزن تقيلة — تتعمل بس لما المستخدم يفتح قسم المخازن */
const MOBILE_HEAVY_SYNC_PREFIXES = [
  "erp_receipts",
  "erp_goods_receipts",
  "erp_transfers",
  "erp_serials",
  "erp_dispatch",
  "erp_stocktake",
  "erp_slotting",
  "erp_stock_movements",
];

let mobileHeavySync = false;

export function setMobileHeavySync(enabled: boolean) {
  mobileHeavySync = Boolean(enabled);
}

export function isMobileHeavySyncEnabled() {
  return mobileHeavySync;
}

function matchesPrefix(key: string, prefixes: string[]) {
  return prefixes.some((prefix) => key === prefix || key.startsWith(prefix));
}

export function shouldSyncKeyOnMobile(key: string): boolean {
  if (matchesPrefix(key, MOBILE_SYNC_PREFIXES)) return true;
  return mobileHeavySync && matchesPrefix(key, MOBILE_HEAVY_SYNC_PREFIXES);
}
