import { loadAccounts, accountNameByCode, type Account } from "@/lib/accounts";
import { getAccountByRole } from "@/lib/chartOfAccounts";
import type { OperationAccountMap } from "@/lib/accountingGovernance";
import type { JournalLine } from "@/lib/journalEntries";

/** ربط systemRole في الشجرة → مفاتيح operationMap */
const ROLE_TO_OPERATION: Record<string, keyof OperationAccountMap> = {
  cash: "cash",
  bank: "bank",
  customers: "customers",
  suppliers: "suppliers",
  sales: "salesRevenue",
  salesReturns: "salesReturns",
  salesDiscount: "salesDiscount",
  tax_vat_credit: "salesVat",
  tax_vat_debit: "taxVatDebit",
  inventory_main: "inventory",
  inventory_sub: "inventorySub",
  purchases: "purchases",
  cogs: "cogs",
  salaries: "payrollExpense",
  payroll_wages_payable: "payrollLiability",
  payroll_income_tax: "payrollIncomeTax",
  payroll_si_expense: "payrollSiExpense",
  payroll_martyrs: "payrollMartyrs",
  purchaseReturns: "purchaseReturns",
  fx_gain: "fxGain",
  fx_loss: "fxLoss",
  depreciation: "depreciation",
};

export const EXPENSE_CATEGORY_OPTIONS = [
  { value: "إيجار", label: "إيجار" },
  { value: "مرتبات", label: "رواتب" },
  { value: "كهرباء ومياه", label: "كهرباء ومياه" },
  { value: "تسويق", label: "تسويق وإعلان" },
  { value: "صيانة", label: "صيانة" },
  { value: "نقل وشحن", label: "نقل وشحن" },
  { value: "مصروفات بنكية", label: "مصروفات بنكية" },
  { value: "أخرى", label: "أخرى" },
] as const;

export function syncOperationMapFromChart(
  base: OperationAccountMap
): OperationAccountMap {
  const accounts = loadAccounts();
  const next = { ...base };
  for (const [role, key] of Object.entries(ROLE_TO_OPERATION)) {
    const acc = getAccountByRole(accounts, role);
    if (acc?.code) next[key] = acc.code;
  }
  if (next.fxLoss) next.fxDiff = next.fxLoss;
  return next;
}

export function resolveAccountLine(code: string): { code: string; name: string } {
  const accounts = loadAccounts();
  return {
    code,
    name: accountNameByCode(accounts, code),
  };
}

export function accountExists(code: string): boolean {
  // اقبل الحساب حتى لو غير مفعّل مؤقتاً — المهم وجوده في الشجرة
  return loadAccounts().some((a) => a.code === code);
}

export function validateJournalLines(lines: JournalLine[]): string | null {
  if (!lines.length) return "القيد فارغ";
  for (const line of lines) {
    if (!line.accountCode?.trim()) return "يرجى إدخال كود الحساب لكل سطر";
    if (!accountExists(line.accountCode)) {
      return `الحساب ${line.accountCode} غير موجود في شجرة الحسابات`;
    }
    if (line.debit < 0 || line.credit < 0) return "المبالغ لا يمكن أن تكون سالبة";
    if (line.debit > 0 && line.credit > 0) return "لا يمكن أن يحتوي السطر على مدين ودائن معاً";
  }
  const totalDebit = lines.reduce((s, l) => s + l.debit, 0);
  const totalCredit = lines.reduce((s, l) => s + l.credit, 0);
  if (totalDebit === 0) return "مجموع المدين صفر";
  if (totalDebit !== totalCredit) return "القيد غير متوازن — المدين يجب أن يساوي الدائن";
  return null;
}

export function enrichJournalLines(lines: JournalLine[]): JournalLine[] {
  const accounts = loadAccounts();
  return lines.map((l) => ({
    ...l,
    accountName: l.accountName || accountNameByCode(accounts, l.accountCode),
  }));
}

export function getExpenseAccount(category: string, payrollCode: string): { code: string; name: string } {
  const map: Record<string, { code: string; name: string }> = {
    إيجار: { code: "533", name: "إيجارات ومرافق" },
    مرتبات: resolveAccountLine(payrollCode),
    "كهرباء ومياه": { code: "533", name: "إيجارات ومرافق" },
    تسويق: { code: "524", name: "دعاية وإعلان" },
    صيانة: { code: "534", name: "صيانة وإصلاحات" },
    "نقل وشحن": { code: "523", name: "نقل مبيعات للعملاء" },
    "مصروفات بنكية": { code: "541", name: "مصروفات وعمولات بنكية" },
    أخرى: { code: "539", name: "مصروفات متنوعة وإكراميات" },
  };
  return map[category] ?? map["أخرى"];
}

export function listSystemAccounts(): Account[] {
  return loadAccounts().filter((a) => a.isSystemAccount && a.isActive);
}
