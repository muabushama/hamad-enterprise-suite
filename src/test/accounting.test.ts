import { describe, expect, it, beforeEach } from "vitest";
import { chartOfAccountsSeed } from "@/lib/chartOfAccounts";
import { validateJournalLines, syncOperationMapFromChart } from "@/lib/accountingOperations";
import { createPayrollJournal } from "@/lib/journalEntries";
import { payrollPeriodJournalBreakdown, recomputeNet, type PayrollStoredRow } from "@/lib/payrollStorage";

const defaultOperationMap = {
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

describe("chart of accounts v3", () => {
  it("has five root sections", () => {
    const roots = chartOfAccountsSeed.filter((a) => !a.parentCode);
    expect(roots.map((r) => r.code).sort()).toEqual(["1", "2", "3", "4", "5"]);
  });

  it("uses numeric codes without dots", () => {
    expect(chartOfAccountsSeed.every((a) => !a.code.includes("."))).toBe(true);
  });

  it("maps system roles to expected codes", () => {
    const byRole = (role: string) => chartOfAccountsSeed.find((a) => a.systemRole === role)?.code;
    expect(byRole("cash")).toBe("1461");
    expect(byRole("customers")).toBe("142");
    expect(byRole("sales")).toBe("41");
    expect(byRole("tax_vat_credit")).toBe("3221");
    expect(byRole("purchases")).toBe("511");
    expect(byRole("payroll_income_tax")).toBe("3222");
    expect(byRole("payroll_martyrs")).toBe("3224");
    expect(byRole("payroll_wages_payable")).toBe("3231");
    expect(byRole("payroll_si_expense")).toBe("532");
    expect(byRole("inventory_main")).toBe("1411");
    expect(byRole("cogs")).toBe("51");
  });
});

describe("journal validation", () => {
  beforeEach(() => {
    localStorage.setItem("erp_accounts_schema", "numeric-v7");
    localStorage.setItem("erp_accounts_v3", JSON.stringify(chartOfAccountsSeed));
  });

  it("rejects unbalanced entries", () => {
    const err = validateJournalLines([
      { accountCode: "1461", accountName: "الصندوق", debit: 100, credit: 0 },
      { accountCode: "142", accountName: "العملاء", debit: 0, credit: 50 },
    ]);
    expect(err).toContain("متوازن");
  });

  it("accepts balanced sales-like entry", () => {
    const err = validateJournalLines([
      { accountCode: "142", accountName: "العملاء", debit: 1140, credit: 0 },
      { accountCode: "41", accountName: "مبيعات", debit: 0, credit: 1000 },
      { accountCode: "3221", accountName: "ضريبة", debit: 0, credit: 140 },
    ]);
    expect(err).toBeNull();
  });
});

describe("operation map sync", () => {
  beforeEach(() => {
    localStorage.setItem("erp_accounts_schema", "numeric-v7");
    localStorage.setItem("erp_accounts_v3", JSON.stringify(chartOfAccountsSeed));
  });

  it("fills operation map from chart roles", () => {
    const map = syncOperationMapFromChart(defaultOperationMap);
    expect(map.cash).toBe("1461");
    expect(map.customers).toBe("142");
    expect(map.salesRevenue).toBe("41");
    expect(map.purchases).toBe("511");
    expect(map.payrollLiability).toBe("3231");
    expect(map.payrollIncomeTax).toBe("3222");
    expect(map.payrollSiExpense).toBe("532");
    expect(map.payrollMartyrs).toBe("3224");
    expect(map.inventory).toBe("1411");
  });
});

describe("payroll journal", () => {
  beforeEach(() => {
    localStorage.setItem("erp_accounts_schema", "numeric-v7");
    localStorage.setItem("erp_accounts_v3", JSON.stringify(chartOfAccountsSeed));
    localStorage.setItem("erp_journal_entries_v3", "[]");
    localStorage.removeItem("erp_accounting_governance_v2");
  });

  it("posts a balanced payroll entry using tax/SI/martyrs accounts", async () => {
    const entry = await createPayrollJournal({
      periodKey: "2026-09",
      grossTotal: 10000,
      netTotal: 8000,
      tax: 500,
      employeeSi: 200,
      companySi: 300,
      martyrs: 5,
      payFrom: "accrual",
    });
    const debit = entry.lines.reduce((s, l) => s + l.debit, 0);
    const credit = entry.lines.reduce((s, l) => s + l.credit, 0);
    expect(debit).toBe(credit);
    expect(debit).toBeGreaterThan(0);
    expect(entry.lines.find((l) => l.accountCode === "531")?.debit).toBe(10705);
    expect(entry.lines.find((l) => l.accountCode === "532")?.debit).toBe(300);
    expect(entry.lines.find((l) => l.accountCode === "3222")?.credit).toBe(500);
    expect(entry.lines.find((l) => l.accountCode === "3224")?.credit).toBe(5);
    expect(validateJournalLines(entry.lines)).toBeNull();
  });

  it("builds journal breakdown from payroll rows without dropping extra columns", () => {
    const row = recomputeNet({
      id: "EMP-TEST",
      name: "اختبار",
      code: "1",
      baseSalary: "5000",
      incentives: "0",
      deductions: "0",
      extraIncentive: "0",
      extraDeduction: "0",
      tax: "0",
      insurance: "0",
      net: "0",
      companyInsurance: "400",
      extra: { custom_note: "x" },
    } as PayrollStoredRow);
    const breakdown = payrollPeriodJournalBreakdown([row]);
    expect(breakdown.grossTotal).toBeGreaterThan(0);
    expect(breakdown.netTotal).toBeGreaterThan(0);
    expect(row.extra?.custom_note).toBe("x");
  });
});
