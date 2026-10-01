import { afterEach, describe, expect, it } from "vitest";
import {
  PAYROLL_DEMO_KEY,
  clearPayrollDemoData,
  isPayrollDemoId,
  seedPayrollDemoData,
} from "@/lib/payrollDemoData";
import { loadCommissions, loadEmployeeDebts, loadPayrollRun } from "@/lib/payrollIslamStorage";
import { loadPayroll, savePayroll } from "@/lib/payrollStorage";
import { loadEmployees } from "@/lib/employeesStorage";

const PERIOD = "2026-08";

afterEach(() => {
  clearPayrollDemoData();
  localStorage.removeItem("erp_employees_v1");
  localStorage.removeItem("erp_payroll_v1");
  localStorage.removeItem("erp_payroll_runs_v1");
  localStorage.removeItem("erp_payroll_commission_v2");
  localStorage.removeItem("erp_payroll_annual_incentives_v2");
  localStorage.removeItem("erp_payroll_debts_v1");
});

describe("بيانات المرتبات التجريبية", () => {
  it("تُحفظ في مفتاح منفصل ولا تُكتب على موظفي أو مرتبات النظام", () => {
    seedPayrollDemoData(PERIOD);

    expect(localStorage.getItem(PAYROLL_DEMO_KEY)).toBeTruthy();
    expect(localStorage.getItem("erp_employees_v1")).toBeNull();
    expect(localStorage.getItem("erp_payroll_v1")).toBeNull();
    expect(localStorage.getItem("erp_payroll_runs_v1")).toBeNull();
    expect(loadEmployees([]).some((e) => isPayrollDemoId(e.id))).toBe(false);

    const rows = loadPayroll(PERIOD);
    expect(rows.filter((r) => isPayrollDemoId(r.id))).toHaveLength(3);

    savePayroll(rows, PERIOD);
    const run = loadPayrollRun(PERIOD);
    expect(run?.rows.some((r) => isPayrollDemoId(r.id))).toBe(false);
    const storedPayroll = JSON.parse(localStorage.getItem("erp_payroll_v1") || "[]") as { id: string }[];
    expect(storedPayroll.some((r) => isPayrollDemoId(r.id))).toBe(false);

    expect(loadCommissions(PERIOD).some((r) => isPayrollDemoId(r.id))).toBe(true);
    expect(loadEmployeeDebts().some((d) => isPayrollDemoId(d.employeeId))).toBe(true);
  });

  it("مسح التجريبي يزيل الصفوف التجريبية فقط", () => {
    seedPayrollDemoData(PERIOD);
    savePayroll(
      [
        {
          id: "EMP-REAL",
          name: "موظف حقيقي",
          code: "100",
          baseSalary: "4000",
          incentives: "0",
          deductions: "0",
          extraIncentive: "0",
          extraDeduction: "0",
          tax: "0",
          insurance: "0",
          net: "4000",
        },
      ],
      PERIOD,
    );
    const before = loadPayroll(PERIOD);
    const realCount = before.filter((r) => !isPayrollDemoId(r.id)).length;
    expect(realCount).toBe(1);
    expect(before.some((r) => isPayrollDemoId(r.id))).toBe(true);

    clearPayrollDemoData();
    expect(localStorage.getItem(PAYROLL_DEMO_KEY)).toBeNull();
    const after = loadPayroll(PERIOD);
    expect(after.some((r) => isPayrollDemoId(r.id))).toBe(false);
    expect(after).toHaveLength(realCount);
    expect(loadPayrollRun(PERIOD)?.rows.length).toBe(realCount);
  });
});
