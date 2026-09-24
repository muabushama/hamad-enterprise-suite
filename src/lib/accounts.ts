import { chartOfAccountsSeed } from "@/lib/chartOfAccounts";
import type { MainSection, FinancialStatement } from "@/lib/chartOfAccounts";
import { loadAccounts, saveAccounts } from "@/lib/accountsStorage";

export type { MainSection, FinancialStatement };
export { mainSectionLabels, statementLabels, sectionStatement, type MainSection, type FinancialStatement } from "@/lib/chartOfAccounts";
export { loadAccounts, saveAccounts, resetAccountsToSeed } from "@/lib/accountsStorage";

export interface Account {
  code: string;
  name: string;
  nameEn: string;
  type:
    | "asset"
    | "fixed_asset"
    | "liability"
    | "long_liability"
    | "equity"
    | "revenue"
    | "cogs"
    | "operating_expense"
    | "admin_expense"
    | "other";
  nature: "debit" | "credit";
  parentCode: string | null;
  balance: number;
  isSystemAccount: boolean;
  systemRole?: string;
  isActive: boolean;
  notes: string;
  createdAt: string;
  accountCategory: "customers" | "suppliers" | "inventory" | "taxes" | "banks" | "general";
  costCenter: string;
  mainSection: MainSection;
  /** القائمة المالية التي يصب فيها الحساب: مركز مالي أو دخل */
  statement: FinancialStatement;
  /** حساب رئيسي/ثابت لا يمكن تعديل بنيته (يُسمح فقط بإضافة فروع وإدخال رصيد) */
  isLocked: boolean;
  /** مخفي من العرض الافتراضي (مثل الأصول غير الملموسة وحق الانتفاع) */
  isHidden: boolean;
  /** رصيد أول المدة */
  openingBalance: number;
}

export const typeLabels: Record<string, string> = {
  asset: "أصول متداولة",
  fixed_asset: "أصول ثابتة",
  liability: "خصوم متداولة",
  long_liability: "خصوم طويلة الأجل",
  equity: "حقوق ملكية",
  revenue: "إيرادات",
  cogs: "تكلفة المبيعات",
  operating_expense: "مصروفات بيعية",
  admin_expense: "مصروفات إدارية",
  other: "مصروفات تمويلية",
};

export const typeColors: Record<string, string> = {
  asset: "bg-blue-500/10 text-blue-600 dark:text-blue-400",
  fixed_asset: "bg-cyan-500/10 text-cyan-600 dark:text-cyan-400",
  liability: "bg-red-500/10 text-red-600 dark:text-red-400",
  long_liability: "bg-rose-500/10 text-rose-600 dark:text-rose-400",
  equity: "bg-purple-500/10 text-purple-600 dark:text-purple-400",
  revenue: "bg-green-500/10 text-green-600 dark:text-green-400",
  cogs: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
  operating_expense: "bg-orange-500/10 text-orange-600 dark:text-orange-400",
  admin_expense: "bg-yellow-500/10 text-yellow-600 dark:text-yellow-400",
  other: "bg-gray-500/10 text-gray-600 dark:text-gray-400",
};

export const mainSectionColors: Record<MainSection, string> = {
  assets: "bg-blue-500/10 text-blue-700 dark:text-blue-300",
  equity: "bg-purple-500/10 text-purple-700 dark:text-purple-300",
  liabilities: "bg-red-500/10 text-red-700 dark:text-red-300",
  revenue: "bg-green-500/10 text-green-700 dark:text-green-300",
  expenses: "bg-amber-500/10 text-amber-700 dark:text-amber-300",
};

export const natureLabels: Record<string, string> = { debit: "مدين", credit: "دائن" };

export const accountCategoryLabels: Record<string, string> = {
  customers: "عملاء",
  suppliers: "موردين",
  inventory: "مخزون",
  taxes: "ضرائب",
  banks: "بنوك",
  general: "عام",
};

export const costCenterOptions = [
  "عام",
  "المبيعات",
  "المشتريات",
  "الإدارة",
  "المخازن",
  "التسويق",
  "الإنتاج",
  "الموارد البشرية",
  "تكنولوجيا المعلومات",
  "الصيانة",
  "النقل والتوزيع",
  "الشؤون القانونية",
];

export const systemRoleLabels: Record<string, string> = {
  cash: "الصندوق",
  bank: "البنك (عملة محلية)",
  customers: "حسابات العملاء",
  suppliers: "الموردون",
  sales: "مبيعات قطع غيار",
  salesReturns: "مردودات المبيعات",
  salesDiscount: "خصم مسموح به",
  tax_vat_debit: "ض.ق.م مدين",
  tax_vat_credit: "ض.ق.م دائن",
  inventory_main: "مخزن قطع غيار رئيسي",
  inventory_sub: "مخزن قطع غيار فرعي",
  purchases: "مشتريات بضاعة",
  purchaseReturns: "مردودات مشتريات",
  cogs: "تكلفة البضاعة المباعة",
  salaries: "أجور ورواتب إدارية",
  payroll_income_tax: "مصلحة الضرائب - كسب عمل",
  payroll_si_expense: "تأمينات اجتماعية",
  payroll_martyrs: "مساهمة تكافلية / أسر الشهداء",
  payroll_wages_payable: "مصروفات مستحقة / أجور مستحقة",
  capital: "رأس المال",
  retained_earnings: "أرباح مرحلة",
  fx_gain: "أرباح فروق عملة",
  fx_loss: "خسائر فروق عملة",
  depreciation: "مجمع إهلاك أصول ثابتة",
};

export const initialAccounts: Account[] = chartOfAccountsSeed;

export function getChildren(accounts: Account[], parentCode: string | null): Account[] {
  return accounts
    .filter((a) => a.parentCode === parentCode)
    .sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }));
}

export function getLevel(code: string): number {
  return code.length;
}

export function getAllDescendantCodes(accounts: Account[], parentCode: string): string[] {
  const children = accounts.filter((a) => a.parentCode === parentCode);
  let codes: string[] = [];
  for (const child of children) {
    codes.push(child.code);
    codes = codes.concat(getAllDescendantCodes(accounts, child.code));
  }
  return codes;
}

export function calcGroupBalance(
  accounts: Account[],
  code: string,
  liveBalanceByCode?: Record<string, number>
): number {
  const children = accounts.filter((a) => a.parentCode === code);
  if (children.length === 0) {
    if (liveBalanceByCode && liveBalanceByCode[code] !== undefined) {
      return liveBalanceByCode[code];
    }
    const acc = accounts.find((a) => a.code === code);
    if (!acc) return 0;
    return (acc.balance || 0) + (acc.openingBalance || 0);
  }
  return children.reduce((sum, c) => sum + calcGroupBalance(accounts, c.code, liveBalanceByCode), 0);
}

/** مجموع الأرصدة الافتتاحية لفرع كامل (للاستخدام في التقارير) */
export function calcGroupOpening(accounts: Account[], code: string): number {
  const children = accounts.filter((a) => a.parentCode === code);
  if (children.length === 0) {
    return accounts.find((a) => a.code === code)?.openingBalance || 0;
  }
  return children.reduce((sum, c) => sum + calcGroupOpening(accounts, c.code), 0);
}

export function formatCurrency(n: number): string {
  const abs = Math.abs(n);
  const formatted = abs.toLocaleString("ar-EG");
  return `${n < 0 ? "-" : ""}${formatted} ج.م`;
}

export function generateNextCode(accounts: Account[], parentCode: string | null): string {
  const siblings = accounts.filter((a) => a.parentCode === parentCode);
  if (parentCode === null) {
    const roots = ["1", "2", "3", "4", "5"];
    const used = new Set(siblings.map((s) => s.code));
    for (const r of roots) if (!used.has(r)) return r;
    const maxRoot = siblings.reduce((max, s) => Math.max(max, parseInt(s.code, 10) || 0), 0);
    return String(maxRoot + 1);
  }
  const parentLen = parentCode.length;
  const maxSuffix = siblings.reduce((max, s) => {
    const suffix = s.code.slice(parentLen);
    return Math.max(max, parseInt(suffix, 10) || 0);
  }, 0);
  return parentCode + String(maxSuffix + 1);
}

export function accountNameByCode(accounts: Account[], code: string): string {
  return accounts.find((a) => a.code === code)?.name ?? code;
}

export function persistAccounts(accounts: Account[]) {
  saveAccounts(accounts);
}

export function getLoadedAccounts(): Account[] {
  return loadAccounts();
}
