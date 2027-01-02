const SETTINGS_KEY = "erp_accounting_governance_v2";
const CLOSINGS_KEY = "erp_accounting_closings_v1";

import { syncOperationMapFromChart } from "@/lib/accountingOperations";
import { readBusinessRaw, writeBusinessRaw } from "@/lib/erpStore";

export type AccountingRole =
  | "creator"
  | "reviewer"
  | "approver"
  | "poster";

export type OperationAccountMap = {
  cash: string;
  bank: string;
  customers: string;
  suppliers: string;
  salesRevenue: string;
  salesReturns: string;
  salesDiscount: string;
  salesVat: string;
  taxVatDebit: string;
  purchases: string;
  payrollExpense: string;
  payrollLiability: string;
  payrollIncomeTax: string;
  payrollSiExpense: string;
  payrollMartyrs: string;
  purchaseReturns: string;
  inventory: string;
  inventorySub: string;
  cogs: string;
  fxDiff: string;
  fxGain: string;
  fxLoss: string;
  prepaidAccrued: string;
  depreciation: string;
  badDebtProvision: string;
};

export type CostCenterNode = {
  id: string;
  name: string;
  parentId: string | null;
  allocationPct?: number;
};

export type AccountingClosingSnapshot = {
  id: string;
  closeType: "daily" | "monthly" | "yearly";
  closeDate: string;
  createdAt: string;
  balances: Record<string, { debit: number; credit: number }>;
};

export type AccountingGovernanceSettings = {
  vatRate: number;
  baseCurrency: string;
  enabledCurrencies: string[];
  currencyRates: Record<string, number>;
  operationMap: OperationAccountMap;
  costCenters: CostCenterNode[];
  roleWorkflow: {
    creatorCanPost: boolean;
    requireReviewer: boolean;
    requireApprover: boolean;
  };
};

const defaultOperationMap: OperationAccountMap = {
  cash: "1461",
  bank: "1462",
  customers: "142",
  suppliers: "321",
  salesRevenue: "41",
  salesReturns: "421",
  salesDiscount: "422",
  salesVat: "3221",
  taxVatDebit: "1431",
  purchases: "511",
  payrollExpense: "531",
  payrollLiability: "3231",
  payrollIncomeTax: "3222",
  payrollSiExpense: "532",
  payrollMartyrs: "3224",
  purchaseReturns: "514",
  inventory: "1411",
  inventorySub: "1412",
  cogs: "51",
  fxDiff: "542",
  fxGain: "44",
  fxLoss: "542",
  prepaidAccrued: "145",
  depreciation: "116",
  badDebtProvision: "144",
};

const defaultSettings: AccountingGovernanceSettings = {
  vatRate: 0.14,
  baseCurrency: "EGP",
  enabledCurrencies: ["EGP", "USD", "EUR", "CNY", "SAR"],
  currencyRates: {
    EGP: 1,
    USD: 49,
    EUR: 53,
    CNY: 6.8,
    SAR: 13,
  },
  operationMap: defaultOperationMap,
  costCenters: [
    { id: "CC-ROOT", name: "عام", parentId: null },
    { id: "CC-SALES", name: "المبيعات", parentId: "CC-ROOT", allocationPct: 35 },
    { id: "CC-WH", name: "المخازن", parentId: "CC-ROOT", allocationPct: 25 },
    { id: "CC-ADMIN", name: "الإدارة", parentId: "CC-ROOT", allocationPct: 20 },
    { id: "CC-HR", name: "الموارد البشرية", parentId: "CC-ROOT", allocationPct: 20 },
  ],
  roleWorkflow: {
    creatorCanPost: false,
    requireReviewer: true,
    requireApprover: true,
  },
};

function hasLegacyAccountCodes(map: Partial<OperationAccountMap>): boolean {
  return Object.values(map).some((code) => typeof code === "string" && code.includes("."));
}

function isIncompleteOperationMap(map: Partial<OperationAccountMap>): boolean {
  const required: (keyof OperationAccountMap)[] = [
    "cash", "bank", "customers", "suppliers", "salesRevenue", "salesReturns",
    "salesVat", "taxVatDebit", "purchases", "payrollExpense", "payrollLiability",
    "payrollIncomeTax", "payrollSiExpense", "payrollMartyrs", "inventory", "cogs",
  ];
  return required.some((k) => !map[k] || typeof map[k] !== "string");
}

export function loadAccountingGovernance(): AccountingGovernanceSettings {
  try {
    const raw = readBusinessRaw(SETTINGS_KEY);
    if (!raw) {
      const defaults = defaultSettings;
      const synced = { ...defaults, operationMap: syncOperationMapFromChart(defaults.operationMap) };
      saveAccountingGovernance(synced);
      return synced;
    }
    const parsed = JSON.parse(raw) as AccountingGovernanceSettings;
    const mergedMap = { ...defaultOperationMap, ...parsed.operationMap };
    const operationMap =
      hasLegacyAccountCodes(mergedMap) || isIncompleteOperationMap(mergedMap)
        ? syncOperationMapFromChart(defaultOperationMap)
        : syncOperationMapFromChart(mergedMap);
    return {
      ...defaultSettings,
      ...parsed,
      operationMap,
      roleWorkflow: { ...defaultSettings.roleWorkflow, ...parsed.roleWorkflow },
      currencyRates: { ...defaultSettings.currencyRates, ...parsed.currencyRates },
      costCenters: parsed.costCenters?.length ? parsed.costCenters : defaultSettings.costCenters,
    };
  } catch {
    return defaultSettings;
  }
}

export function saveAccountingGovernance(s: AccountingGovernanceSettings) {
  void writeBusinessRaw(SETTINGS_KEY, JSON.stringify(s));
}

export function resetAccountingGovernanceToDefaults(): AccountingGovernanceSettings {
  void writeBusinessRaw(SETTINGS_KEY, JSON.stringify(defaultSettings));
  return defaultSettings;
}

export function loadClosings(): AccountingClosingSnapshot[] {
  try {
    const raw = readBusinessRaw(CLOSINGS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as AccountingClosingSnapshot[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveClosings(rows: AccountingClosingSnapshot[]) {
  void writeBusinessRaw(CLOSINGS_KEY, JSON.stringify(rows));
}

export function isDateLocked(date: string): boolean {
  const closings = loadClosings();
  const d = new Date(date);
  return closings.some((c) => {
    const cd = new Date(c.closeDate);
    if (c.closeType === "daily") return date <= c.closeDate;
    if (c.closeType === "monthly")
      return d.getFullYear() < cd.getFullYear() || (d.getFullYear() === cd.getFullYear() && d.getMonth() <= cd.getMonth());
    return d.getFullYear() <= cd.getFullYear();
  });
}

export function takeClosingSnapshot(
  closeType: "daily" | "monthly" | "yearly",
  closeDate: string,
  balances: Record<string, { debit: number; credit: number }>
) {
  const rows = loadClosings();
  const snapshot: AccountingClosingSnapshot = {
    id: `CLS-${Date.now()}`,
    closeType,
    closeDate,
    balances,
    createdAt: new Date().toISOString(),
  };
  saveClosings([snapshot, ...rows]);
  return snapshot;
}

export function getLatestClosing(): AccountingClosingSnapshot | null {
  const rows = loadClosings();
  return rows[0] || null;
}
