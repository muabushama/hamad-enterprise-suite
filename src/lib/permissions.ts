export const PERMISSION_KEYS = [
  "manageEmployees",
  "manageDepartments",
  "manageShifts",
  "manageLocations",
  "manageAttendance",
  "manageLeaves",
  "managePolicy",
  "managePayroll",
  "manageTasks",
  "managePerformance",
  "manageMessages",
  "manageSales",
  "manageParties",
  "manageProducts",
  "managePurchases",
  "manageWarehouses",
  "manageFinance",
  "manageContainers",
  "manageAi",
  "manageMaintenance",
  "manageLegal",
  "manageAssets",
] as const;

export type PermissionKey = (typeof PERMISSION_KEYS)[number];
export type PermissionMap = Record<PermissionKey, boolean>;

/** تقييد الشاشات والكيانات داخل القسم — المصفوفة الفارغة = لا شيء، والحقل الغائب = الكل */
export type AccessScope = {
  pages?: string[];
  warehouseIds?: string[];
  branchIds?: string[];
  locationIds?: string[];
  departmentIds?: string[];
};

export function emptyAccessScope(): AccessScope {
  return {};
}

function cleanIdList(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const ids = raw.map((x) => String(x || "").trim()).filter(Boolean);
  return ids;
}

export function normalizeAccessScope(raw?: AccessScope | null): AccessScope {
  if (!raw || typeof raw !== "object") return {};
  const pages = cleanIdList(raw.pages);
  const warehouseIds = Array.isArray(raw.warehouseIds) ? raw.warehouseIds.map((x) => String(x || "").trim()).filter(Boolean) : undefined;
  const branchIds = Array.isArray(raw.branchIds) ? raw.branchIds.map((x) => String(x || "").trim()).filter(Boolean) : undefined;
  const locationIds = Array.isArray(raw.locationIds) ? raw.locationIds.map((x) => String(x || "").trim()).filter(Boolean) : undefined;
  const departmentIds = Array.isArray(raw.departmentIds) ? raw.departmentIds.map((x) => String(x || "").trim()).filter(Boolean) : undefined;
  const scope: AccessScope = {};
  if (pages?.length) scope.pages = pages;
  if (raw.warehouseIds) scope.warehouseIds = warehouseIds || [];
  if (raw.branchIds) scope.branchIds = branchIds || [];
  if (raw.locationIds) scope.locationIds = locationIds || [];
  if (raw.departmentIds) scope.departmentIds = departmentIds || [];
  return scope;
}

export function scopeRestrictsList(ids: string[] | undefined): ids is string[] {
  return Array.isArray(ids);
}

export const PERMISSION_LABELS: Record<PermissionKey, string> = {
  manageEmployees: "الموظفون",
  manageDepartments: "الأقسام والهيكل",
  manageShifts: "الشفتات",
  manageLocations: "أماكن العمل",
  manageAttendance: "الحضور والانصراف",
  manageLeaves: "الإجازات",
  managePolicy: "السياسة والعطل",
  managePayroll: "الرواتب",
  manageTasks: "المهام",
  managePerformance: "مؤشر أداء الموظفين",
  manageMessages: "الرسائل",
  manageSales: "المبيعات",
  manageParties: "العملاء والموردين",
  manageProducts: "المنتجات",
  managePurchases: "المشتريات والاستيراد",
  manageWarehouses: "المخازن والجرد",
  manageFinance: "الحسابات والخزينة",
  manageContainers: "تحميل الحاويات",
  manageAi: "الذكاء الاصطناعي",
  manageMaintenance: "الصيانة والدعم",
  manageLegal: "الشؤون القانونية",
  manageAssets: "الأصول والعقارات",
};

export const PERMISSION_GROUPS: { title: string; keys: PermissionKey[] }[] = [
  {
    title: "الموارد البشرية",
    keys: [
      "manageEmployees",
      "manageShifts",
      "manageAttendance",
      "manageLeaves",
      "managePolicy",
      "managePayroll",
      "manageTasks",
      "managePerformance",
      "manageMessages",
    ],
  },
  {
    title: "الأقسام والهياكل",
    keys: ["manageDepartments", "manageLocations"],
  },
  {
    title: "العمليات والتجارة",
    keys: [
      "manageSales",
      "manageParties",
      "manageProducts",
      "managePurchases",
      "manageWarehouses",
      "manageFinance",
      "manageContainers",
    ],
  },
  {
    title: "إدارات أخرى",
    keys: ["manageAi", "manageMaintenance", "manageLegal", "manageAssets"],
  },
];

const HR_PERMISSION_KEYS: PermissionKey[] = [
  ...PERMISSION_GROUPS[0].keys,
  ...PERMISSION_GROUPS[1].keys,
];

export function emptyPermissions(value = false): PermissionMap {
  return Object.fromEntries(PERMISSION_KEYS.map((k) => [k, value])) as PermissionMap;
}

/** حسابات HR القديمة بدون خريطة صلاحيات → كل شاشات الموارد البشرية مفتوحة */
export function defaultHrPermissions(): PermissionMap {
  const map = emptyPermissions(false);
  for (const key of HR_PERMISSION_KEYS) map[key] = true;
  return map;
}

export function normalizePermissions(raw?: Partial<Record<string, boolean>> | null): PermissionMap {
  const base = defaultHrPermissions();
  if (!raw || typeof raw !== "object") return base;
  const hasAnyKey = PERMISSION_KEYS.some((k) => k in raw);
  if (!hasAnyKey) return base;
  const map = emptyPermissions(false);
  for (const key of PERMISSION_KEYS) {
    map[key] = raw[key] === true;
  }
  return map;
}

export function allPermissionsGranted(): PermissionMap {
  return emptyPermissions(true);
}

export function countGranted(perms: PermissionMap): number {
  return PERMISSION_KEYS.filter((k) => perms[k]).length;
}

export function permissionGranted(
  isAdmin: boolean,
  perms: PermissionMap | undefined,
  key: PermissionKey
): boolean {
  if (isAdmin) return true;
  return perms?.[key] === true;
}

const ALWAYS_ALLOWED_PATHS = ["/", "/home", "/tools/voice-search"];

/** أطول بادئة أولاً حتى لا يغطي /hr/employees باقي شاشات الموظفين */
const PATH_PERMISSIONS: { prefix: string; key: PermissionKey }[] = [
  { prefix: "/hr/employees/departments", key: "manageDepartments" },
  { prefix: "/hr/employees/shifts", key: "manageShifts" },
  { prefix: "/hr/employees/holidays", key: "managePolicy" },
  { prefix: "/hr/employees", key: "manageEmployees" },
  { prefix: "/hr/departments", key: "manageDepartments" },
  { prefix: "/hr/shifts", key: "manageShifts" },
  { prefix: "/hr/locations", key: "manageLocations" },
  { prefix: "/hr/leave-policy", key: "managePolicy" },
  { prefix: "/hr/attendance", key: "manageAttendance" },
  { prefix: "/hr/leaves", key: "manageLeaves" },
  { prefix: "/hr/payroll-2", key: "managePayroll" },
  { prefix: "/hr/google-sheets", key: "managePayroll" },
  { prefix: "/hr/payroll", key: "managePayroll" },
  { prefix: "/hr/debts", key: "managePayroll" },
  { prefix: "/hr/tasks", key: "manageTasks" },
  { prefix: "/hr/task-categories", key: "manageTasks" },
  { prefix: "/hr/kpis", key: "managePerformance" },
  { prefix: "/messages", key: "manageMessages" },
  { prefix: "/sales", key: "manageSales" },
  { prefix: "/parties", key: "manageParties" },
  { prefix: "/products", key: "manageProducts" },
  { prefix: "/purchases", key: "managePurchases" },
  { prefix: "/warehouse", key: "manageWarehouses" },
  { prefix: "/stocktake", key: "manageWarehouses" },
  { prefix: "/finance", key: "manageFinance" },
  { prefix: "/containers", key: "manageContainers" },
  { prefix: "/ai", key: "manageAi" },
  { prefix: "/maintenance", key: "manageMaintenance" },
  { prefix: "/support", key: "manageMaintenance" },
  { prefix: "/legal", key: "manageLegal" },
  { prefix: "/assets", key: "manageAssets" },
  { prefix: "/realestate", key: "manageAssets" },
];

function pathMatches(pathname: string, prefix: string) {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

export function staffCanAccessPath(pathname: string, perms: PermissionMap, scope?: AccessScope): boolean {
  if (ALWAYS_ALLOWED_PATHS.some((p) => pathMatches(pathname, p))) return true;
  const hit = PATH_PERMISSIONS.find((row) => pathMatches(pathname, row.prefix));
  if (!hit || perms[hit.key] !== true) return false;
  const allowedPages = (scope?.pages?.length ? scope.pages : pagesForPermission(hit.key).map((p) => p.url))
    .filter((url) => MENU_ITEM_PERMISSION[url] === hit.key)
    .sort((a, b) => b.length - a.length);
  if (!allowedPages.length) return false;
  return allowedPages.some((url) => pathMatches(pathname, url));
}

const MENU_ITEM_PERMISSION: Record<string, PermissionKey> = {
  "/hr/employees": "manageEmployees",
  "/hr/employees/departments": "manageDepartments",
  "/hr/employees/shifts": "manageShifts",
  "/hr/locations": "manageLocations",
  "/hr/attendance": "manageAttendance",
  "/hr/leaves": "manageLeaves",
  "/hr/leave-policy": "managePolicy",
  "/hr/employees/holidays": "managePolicy",
  "/hr/payroll": "managePayroll",
  "/hr/payroll-2": "managePayroll",
  "/hr/google-sheets": "managePayroll",
  "/hr/debts": "managePayroll",
  "/hr/tasks": "manageTasks",
  "/hr/task-categories": "manageTasks",
  "/hr/kpis": "managePerformance",
  "/messages": "manageMessages",
  "/sales/invoices": "manageSales",
  "/sales/pos": "manageSales",
  "/sales/pos/invoices": "manageSales",
  "/sales/pos/customers": "manageSales",
  "/sales/pending": "manageSales",
  "/sales/quotes": "manageSales",
  "/sales/returns": "manageSales",
  "/sales/installments": "manageSales",
  "/sales/checks": "manageSales",
  "/sales/promissory-notes": "manageSales",
  "/finance/payment-plans": "manageFinance",
  "/parties/customers": "manageParties",
  "/parties/suppliers": "manageParties",
  "/parties/customer-suppliers": "manageParties",
  "/parties/supplier-groups": "manageParties",
  "/parties/opening-stock": "manageParties",
  "/products/all": "manageProducts",
  "/products/new": "manageProducts",
  "/products/units": "manageProducts",
  "/products/brands": "manageProducts",
  "/products/origins": "manageProducts",
  "/products/categories": "manageProducts",
  "/products/sales-groups": "manageProducts",
  "/products/card": "manageProducts",
  "/purchases/invoices": "managePurchases",
  "/purchases/invoices/local": "managePurchases",
  "/purchases/invoices/import": "managePurchases",
  "/purchases/shipments": "managePurchases",
  "/purchases/customs": "managePurchases",
  "/purchases/lcs": "managePurchases",
  "/purchases/landed-cost": "managePurchases",
  "/purchases/currency": "managePurchases",
  "/warehouse/inventory": "manageWarehouses",
  "/warehouse/management": "manageWarehouses",
  "/warehouse/product-tree": "manageWarehouses",
  "/warehouse/placement": "manageWarehouses",
  "/warehouse/serials": "manageWarehouses",
  "/warehouse/receipts": "manageWarehouses",
  "/warehouse/goods-receipts": "manageWarehouses",
  "/warehouse/dispatch": "manageWarehouses",
  "/warehouse/transfer": "manageWarehouses",
  "/warehouse/item-card": "manageWarehouses",
  "/warehouse/branches": "manageWarehouses",
  "/warehouse/slotting-setup": "manageWarehouses",
  "/stocktake": "manageWarehouses",
  "/finance/treasury": "manageFinance",
  "/finance/accounts": "manageFinance",
  "/finance/expenses": "manageFinance",
  "/finance/journal": "manageFinance",
  "/finance/treemap": "manageFinance",
  "/finance/reports": "manageFinance",
  "/finance/commercial-reports": "manageFinance",
  "/containers": "manageContainers",
  "/containers/shipments": "manageContainers",
  "/containers/new": "manageContainers",
  "/containers/types": "manageContainers",
  "/containers/manual": "manageContainers",
  "/containers/ai": "manageContainers",
  "/containers/results": "manageContainers",
  "/containers/candidates": "manageContainers",
  "/containers/vision": "manageContainers",
  "/containers/reports": "manageContainers",
  "/ai/assistant": "manageAi",
  "/ai/insights": "manageAi",
  "/maintenance/jobcards": "manageMaintenance",
  "/support/tickets": "manageMaintenance",
  "/support/suggestions": "manageMaintenance",
  "/maintenance": "manageMaintenance",
  "/legal/cases": "manageLegal",
  "/legal/contracts": "manageLegal",
  "/realestate": "manageAssets",
  "/assets": "manageAssets",
};

export const PERMISSION_PAGES: { key: PermissionKey; url: string; label: string }[] = [
  { key: "manageEmployees", url: "/hr/employees", label: "الموظفون" },
  { key: "manageShifts", url: "/hr/employees/shifts", label: "الشفتات" },
  { key: "manageAttendance", url: "/hr/attendance", label: "الحضور والانصراف" },
  { key: "manageLeaves", url: "/hr/leaves", label: "الإجازات" },
  { key: "managePolicy", url: "/hr/leave-policy", label: "أنواع الإجازات/التأخير" },
  { key: "managePolicy", url: "/hr/employees/holidays", label: "السياسات والعطل" },
  { key: "managePayroll", url: "/hr/payroll-2", label: "رفع شيت المرتبات" },
  { key: "managePayroll", url: "/hr/google-sheets", label: "ربط Google Sheet" },
  { key: "managePayroll", url: "/hr/debts", label: "المديونيات والسلف" },
  { key: "manageTasks", url: "/hr/tasks", label: "المهام" },
  { key: "manageTasks", url: "/hr/task-categories", label: "أنواع المهام وتصنيفها" },
  { key: "managePerformance", url: "/hr/kpis", label: "مؤشر أداء الموظفين" },
  { key: "manageMessages", url: "/messages", label: "الرسائل" },
  { key: "manageDepartments", url: "/hr/employees/departments", label: "هيكل الأقسام" },
  { key: "manageLocations", url: "/hr/locations", label: "أماكن العمل" },
  { key: "manageSales", url: "/sales/invoices", label: "فواتير البيع" },
  { key: "manageSales", url: "/sales/pos", label: "نقطة البيع POS" },
  { key: "manageSales", url: "/sales/pos/invoices", label: "فواتير نقطة البيع" },
  { key: "manageSales", url: "/sales/pos/customers", label: "عملاء نقاط البيع" },
  { key: "manageSales", url: "/sales/pending", label: "المبيعات المنتظرة" },
  { key: "manageSales", url: "/sales/quotes", label: "عروض الأسعار" },
  { key: "manageSales", url: "/sales/returns", label: "المرتجعات" },
  { key: "manageSales", url: "/sales/installments", label: "الأقساط" },
  { key: "manageSales", url: "/sales/checks", label: "الشيكات" },
  { key: "manageSales", url: "/sales/promissory-notes", label: "الكمبيالات" },
  { key: "manageParties", url: "/parties/customers", label: "العملاء" },
  { key: "manageParties", url: "/parties/suppliers", label: "الموردين" },
  { key: "manageParties", url: "/parties/customer-suppliers", label: "عميل مورد" },
  { key: "manageParties", url: "/parties/supplier-groups", label: "مجموعات الموردين" },
  { key: "manageParties", url: "/parties/opening-stock", label: "بضاعة أول المدة" },
  { key: "manageProducts", url: "/products/all", label: "جميع المنتجات" },
  { key: "manageProducts", url: "/products/new", label: "إضافة منتج" },
  { key: "manageProducts", url: "/products/units", label: "الوحدات" },
  { key: "manageProducts", url: "/products/brands", label: "العلامات التجارية" },
  { key: "manageProducts", url: "/products/origins", label: "بلد المنشأ" },
  { key: "manageProducts", url: "/products/categories", label: "التصنيفات" },
  { key: "manageProducts", url: "/products/sales-groups", label: "المجموعات البيعية" },
  { key: "manageProducts", url: "/products/card", label: "كارت المنتج" },
  { key: "managePurchases", url: "/purchases/invoices", label: "فواتير الشراء" },
  { key: "managePurchases", url: "/purchases/invoices/local", label: "فاتورة شراء مصرية" },
  { key: "managePurchases", url: "/purchases/invoices/import", label: "فاتورة شراء استيرادية" },
  { key: "managePurchases", url: "/purchases/shipments", label: "الشحنات" },
  { key: "managePurchases", url: "/purchases/customs", label: "الجمارك والإفراج" },
  { key: "managePurchases", url: "/purchases/lcs", label: "الاعتمادات المستندية" },
  { key: "managePurchases", url: "/purchases/landed-cost", label: "التكلفة الاستيرادية" },
  { key: "managePurchases", url: "/purchases/currency", label: "أسعار العملات" },
  { key: "manageWarehouses", url: "/warehouse/inventory", label: "المخزون" },
  { key: "manageWarehouses", url: "/warehouse/management", label: "إدارة المخازن" },
  { key: "manageWarehouses", url: "/warehouse/product-tree", label: "شجرة المنتجات" },
  { key: "manageWarehouses", url: "/warehouse/placement", label: "تسكين المنتجات" },
  { key: "manageWarehouses", url: "/warehouse/serials", label: "الأرقام التسلسلية" },
  { key: "manageWarehouses", url: "/warehouse/receipts", label: "إذن فاتورة" },
  { key: "manageWarehouses", url: "/warehouse/goods-receipts", label: "إذن استلام" },
  { key: "manageWarehouses", url: "/warehouse/dispatch", label: "أذون الصرف" },
  { key: "manageWarehouses", url: "/warehouse/transfer", label: "إذن نقل" },
  { key: "manageWarehouses", url: "/warehouse/item-card", label: "كارت المنتج (حركة مخزون)" },
  { key: "manageWarehouses", url: "/warehouse/branches", label: "فروع النشاط" },
  { key: "manageWarehouses", url: "/warehouse/slotting-setup", label: "إعداد المخزن للذكاء الاصطناعي" },
  { key: "manageWarehouses", url: "/stocktake", label: "عمليات الجرد" },
  { key: "manageFinance", url: "/finance/treasury", label: "الخزينة" },
  { key: "manageFinance", url: "/finance/accounts", label: "شجرة الحسابات" },
  { key: "manageFinance", url: "/finance/expenses", label: "المصروفات" },
  { key: "manageFinance", url: "/finance/journal", label: "القيود المحاسبية" },
  { key: "manageFinance", url: "/finance/treemap", label: "خريطة الحسابات" },
  { key: "manageFinance", url: "/finance/reports", label: "التقارير المالية" },
  { key: "manageFinance", url: "/finance/commercial-reports", label: "تقارير المشتريات والمبيعات" },
  { key: "manageFinance", url: "/finance/payment-plans", label: "دفعات مالية" },
  { key: "manageContainers", url: "/containers", label: "لوحة التحميل" },
  { key: "manageContainers", url: "/containers/shipments", label: "شحنات التحميل" },
  { key: "manageContainers", url: "/containers/new", label: "تحسين تحميل جديد" },
  { key: "manageContainers", url: "/containers/types", label: "الحاويات" },
  { key: "manageContainers", url: "/containers/manual", label: "التحميل اليدوي" },
  { key: "manageContainers", url: "/containers/ai", label: "التحميل بالذكاء الاصطناعي" },
  { key: "manageContainers", url: "/containers/results", label: "نتائج التحسين" },
  { key: "manageContainers", url: "/containers/candidates", label: "المنتجات المرشحة" },
  { key: "manageContainers", url: "/containers/vision", label: "Computer Vision" },
  { key: "manageContainers", url: "/containers/reports", label: "تقارير التحميل" },
  { key: "manageAi", url: "/ai/assistant", label: "شات AI السيستم" },
  { key: "manageAi", url: "/ai/insights", label: "التحليلات والتوقعات" },
  { key: "manageMaintenance", url: "/maintenance/jobcards", label: "تذاكر الصيانة" },
  { key: "manageMaintenance", url: "/support/tickets", label: "الشكاوى" },
  { key: "manageMaintenance", url: "/support/suggestions", label: "المقترحات" },
  { key: "manageMaintenance", url: "/maintenance", label: "الصيانة العامة" },
  { key: "manageLegal", url: "/legal/cases", label: "الشؤون القانونية" },
  { key: "manageLegal", url: "/legal/contracts", label: "العقود" },
  { key: "manageAssets", url: "/realestate", label: "العقارات" },
  { key: "manageAssets", url: "/assets", label: "الأصول الثابتة" },
];

export function pagesForPermission(key: PermissionKey) {
  return PERMISSION_PAGES.filter((p) => p.key === key);
}

export function allPagesOfGrantedModules(perms: PermissionMap): string[] {
  return PERMISSION_PAGES.filter((p) => perms[p.key]).map((p) => p.url);
}

export function isPageAllowed(url: string, perms: PermissionMap, scope?: AccessScope): boolean {
  const key = MENU_ITEM_PERMISSION[url];
  if (!key || perms[key] !== true) return false;
  if (!scope?.pages?.length) return true;
  return scope.pages.some((page) => url === page || url.startsWith(`${page}/`));
}

export function filterMenuByPermissions<T extends { items: { url: string }[] }>(
  groups: T[],
  perms: PermissionMap,
  scope?: AccessScope,
): T[] {
  return groups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => {
        if (item.url === "/home" || item.url === "/") return true;
        if (item.url === "/tools/voice-search") return true;
        if (item.url.startsWith("/admin")) return false;
        return isPageAllowed(item.url, perms, scope);
      }),
    }))
    .filter((group) => group.items.length > 0);
}

const FIRST_PATH_CANDIDATES = [
  "/hr/attendance",
  "/hr/employees",
  "/hr/payroll-2",
  "/sales/invoices",
  "/warehouse/inventory",
  "/warehouse/receipts",
  "/finance/treasury",
  "/products/all",
  "/purchases/invoices",
  "/home",
];

export function firstAllowedStaffPath(perms: PermissionMap, scope?: AccessScope): string {
  for (const path of FIRST_PATH_CANDIDATES) {
    if (staffCanAccessPath(path, perms, scope)) return path;
  }
  const fallback = PERMISSION_PAGES.find((p) => isPageAllowed(p.url, perms, scope));
  return fallback?.url || "/home";
}
