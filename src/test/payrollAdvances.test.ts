import { beforeEach, describe, expect, it } from "vitest";
import {
  createAdvanceRequest,
  decideAdvanceRequest,
  loadAdvanceRequests,
  suggestMonthlyInstallment,
  updateAdvancePlan,
} from "@/lib/payrollAdvances";
import { debtInstallmentForPeriod, loadEmployeeDebts, settleDebtPeriod } from "@/lib/payrollIslamStorage";
import { n } from "@/lib/islamPayrollEngine";
import { DEFAULT_EMPLOYEES, saveEmployees } from "@/lib/employeesStorage";

describe("payroll advances installment plan", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("suggests monthly installment from amount and months", () => {
    expect(suggestMonthlyInstallment(15000, 10)).toBe("1500");
  });

  it("lets admin set months, installment and start date on approve", () => {
    createAdvanceRequest({
      employeeId: "EMP-9",
      employeeName: "موظف سلفة",
      amount: "15000",
      reason: "احتياج",
    });
    const pending = loadAdvanceRequests()[0];
    const approved = decideAdvanceRequest(pending.id, "approved", "admin", {
      months: 10,
      monthlyInstallment: "1500",
      startDate: "2026-04-01",
    });
    expect(approved?.status).toBe("approved");
    expect(approved?.months).toBe(10);
    expect(n(approved?.monthlyInstallment)).toBe(1500);
    expect(approved?.startDate).toBe("2026-04-01");
    expect(approved?.endDate).toBe("2027-01-31");

    const debt = loadEmployeeDebts().find((d) => d.employeeId === "EMP-9");
    expect(n(debt?.monthlyInstallment)).toBe(1500);
    expect(debt?.startDate).toBe("2026-04-01");
    expect(debtInstallmentForPeriod("EMP-9", "2026-03")).toBe(0);
    expect(debtInstallmentForPeriod("EMP-9", "2026-04")).toBe(1500);
    expect(debtInstallmentForPeriod("EMP-9", "2027-01")).toBe(1500);
    expect(debtInstallmentForPeriod("EMP-9", "2027-02")).toBe(0);
  });

  it("settles installment so remaining shrinks and period is not charged twice", () => {
    createAdvanceRequest({
      employeeId: "EMP-8",
      employeeName: "موظف سلفة 2",
      amount: "15000",
    });
    const pending = loadAdvanceRequests()[0];
    decideAdvanceRequest(pending.id, "approved", "admin", {
      months: 10,
      monthlyInstallment: "1500",
      startDate: "2026-04-01",
    });
    settleDebtPeriod("EMP-8", "2026-04", 1500, "موظف سلفة 2");
    const debt = loadEmployeeDebts().find((d) => d.employeeId === "EMP-8");
    expect(n(debt?.paid)).toBe(1500);
    expect(n(debt?.remaining)).toBe(13500);
    expect(debtInstallmentForPeriod("EMP-8", "2026-04")).toBe(0);
    expect(debtInstallmentForPeriod("EMP-8", "2026-05")).toBe(1500);
  });

  it("lets each employee have a different repayment plan", () => {
    saveEmployees([
      { ...DEFAULT_EMPLOYEES[0], id: "EMP-A", name: "موظف أ", salary: "10000" },
      { ...DEFAULT_EMPLOYEES[0], id: "EMP-B", name: "موظف ب", salary: "8000" },
    ]);
    const first = createAdvanceRequest({ employeeId: "EMP-A", employeeName: "موظف أ", amount: "15000" });
    const second = createAdvanceRequest({ employeeId: "EMP-B", employeeName: "موظف ب", amount: "15000" });

    decideAdvanceRequest(first.id, "approved", "admin", {
      months: 10,
      monthlyInstallment: "1500",
      startDate: "2026-04-01",
      deductFromSalary: true,
      deductMode: "amount",
    });
    decideAdvanceRequest(second.id, "approved", "admin", {
      startDate: "2026-05-01",
      endDate: "2026-07-31",
      deductFromSalary: true,
      deductMode: "percent",
      percentOfSalary: "25",
    });

    const a = loadAdvanceRequests().find((r) => r.employeeId === "EMP-A");
    const b = loadAdvanceRequests().find((r) => r.employeeId === "EMP-B");
    expect(a?.months).toBe(10);
    expect(n(a?.monthlyInstallment)).toBe(1500);
    expect(b?.months).toBe(3);
    expect(n(b?.monthlyInstallment)).toBe(2000);
    expect(b?.deductMode).toBe("percent");
    expect(debtInstallmentForPeriod("EMP-A", "2026-04")).toBe(1500);
    expect(debtInstallmentForPeriod("EMP-B", "2026-04")).toBe(0);
    expect(debtInstallmentForPeriod("EMP-B", "2026-05")).toBe(2000);
  });

  it("can approve without deducting from salary", () => {
    createAdvanceRequest({ employeeId: "EMP-C", employeeName: "موظف ج", amount: "9000" });
    const pending = loadAdvanceRequests()[0];
    decideAdvanceRequest(pending.id, "approved", "admin", {
      months: 6,
      monthlyInstallment: "1500",
      startDate: "2026-04-01",
      deductFromSalary: false,
    });
    expect(debtInstallmentForPeriod("EMP-C", "2026-04")).toBe(0);
    const debt = loadEmployeeDebts().find((d) => d.employeeId === "EMP-C");
    expect(debt?.deductFromSalary).toBe(false);
    expect(n(debt?.total)).toBe(9000);
  });

  it("updates an approved employee plan without changing other debts", () => {
    createAdvanceRequest({ employeeId: "EMP-D", employeeName: "موظف د", amount: "12000" });
    const pending = loadAdvanceRequests()[0];
    decideAdvanceRequest(pending.id, "approved", "admin", {
      months: 12,
      monthlyInstallment: "1000",
      startDate: "2026-01-01",
    });
    updateAdvancePlan(pending.id, "admin", {
      months: 4,
      monthlyInstallment: "3000",
      startDate: "2026-06-01",
    });
    const updated = loadAdvanceRequests()[0];
    expect(updated.months).toBe(4);
    expect(n(updated.monthlyInstallment)).toBe(3000);
    expect(updated.startDate).toBe("2026-06-01");
    expect(debtInstallmentForPeriod("EMP-D", "2026-01")).toBe(0);
    expect(debtInstallmentForPeriod("EMP-D", "2026-06")).toBe(3000);
  });
});
