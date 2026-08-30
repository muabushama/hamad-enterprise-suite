import { describe, it, expect, beforeEach } from "vitest";
import { chartOfAccountsSeed } from "@/lib/chartOfAccounts";
import { validateJournalLines, syncOperationMapFromChart } from "@/lib/accountingOperations";
import { syncOperationMapFromChart } from "@/lib/accountingOperations";
import { chartOfAccountsSeed } from "@/lib/chartOfAccounts";

const defaultOperationMap = {
  cash: "1461",
  bank: "1462",
  customers: "142",
  suppliers: "321",
  salesRevenue: "41",
  salesReturns: "42",
  salesVat: "3221",
  taxVatDebit: "1431",
  purchases: "511",
  payrollExpense: "531",
  payrollLiability: "322",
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
  });
});

describe("journal validation", () => {
  beforeEach(() => {
    localStorage.setItem("erp_accounts_schema", "numeric-v3");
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
    localStorage.setItem("erp_accounts_schema", "numeric-v3");
    localStorage.setItem("erp_accounts_v3", JSON.stringify(chartOfAccountsSeed));
  });

  it("fills operation map from chart roles", () => {
    const map = syncOperationMapFromChart(defaultOperationMap);
    expect(map.cash).toBe("1461");
    expect(map.customers).toBe("142");
    expect(map.salesRevenue).toBe("41");
    expect(map.purchases).toBe("511");
  });
});
