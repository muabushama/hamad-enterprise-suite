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
    ],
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

const HR_PERMISSION_KEYS: PermissionKey[] = PERMISSION_GROUPS[0].keys;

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
  { prefix: "/hr/payroll", key: "managePayroll" },
  { prefix: "/hr/debts", key: "managePayroll" },
  { prefix: "/hr/tasks", key: "manageTasks" },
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

export function staffCanAccessPath(pathname: string, perms: PermissionMap): boolean {
  if (ALWAYS_ALLOWED_PATHS.some((p) => pathMatches(pathname, p))) return true;
  const hit = PATH_PERMISSIONS.find((row) => pathMatches(pathname, row.prefix));
  if (!hit) return false;
  return perms[hit.key] === true;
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
  "/hr/debts": "managePayroll",
  "/hr/tasks": "manageTasks",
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

export function filterMenuByPermissions<T extends { items: { url: string }[] }>(
  groups: T[],
  perms: PermissionMap
): T[] {
  return groups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => {
        if (item.url === "/home" || item.url === "/") return true;
        if (item.url === "/tools/voice-search") return true;
        if (item.url.startsWith("/admin")) return false;
        const key = MENU_ITEM_PERMISSION[item.url];
        if (!key) return false;
        return perms[key] === true;
      }),
    }))
    .filter((group) => group.items.length > 0);
}

export function firstAllowedStaffPath(perms: PermissionMap): string {
  if (perms.manageAttendance) return "/hr/attendance";
  if (perms.manageEmployees) return "/hr/employees";
  if (perms.managePayroll) return "/hr/payroll-2";
  if (perms.manageSales) return "/sales/invoices";
  if (perms.manageWarehouses) return "/warehouse/inventory";
  if (perms.manageFinance) return "/finance/treasury";
  return "/home";
}
