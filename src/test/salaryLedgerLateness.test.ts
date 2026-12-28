import { beforeEach, describe, expect, it, vi } from "vitest";
import { saveEmployees } from "@/lib/employeesStorage";
import { buildSalaryLedger } from "@/lib/employeeSalaryLedger";

vi.mock("@/lib/hrKpiEngine", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/hrKpiEngine")>();
  return {
    ...actual,
    computeEmployeeKpi: (...args: Parameters<typeof actual.computeEmployeeKpi>) => ({
      ...actual.computeEmployeeKpi(...args),
      totalDelayHours: 7,
      latePermissionDeduction: 5,
    }),
  };
});

describe("salary ledger lateness line", () => {
  beforeEach(() => {
    localStorage.clear();
    saveEmployees([
      {
        id: "EMP-090",
        name: "موظف اختبار",
        department: "المحاسبة",
        position: "محاسب",
        phone: "",
        salary: "3000",
        joinDate: "2026-01-01",
        status: "active",
        salaryCode: "EMP-090",
      },
    ]);
  });

  it("does not auto-deduct KPI lateness from the monthly salary", () => {
    const ledger = buildSalaryLedger("EMP-090", "2026-10", { row: null });
    expect(ledger.kpiDeductions.find((line) => line.kind === "lateness")).toBeUndefined();
    expect(ledger.kpiNet).toBe(0);
    expect(ledger.finalMonthly).toBe(3000);
  });
});
