import { beforeEach, describe, expect, it } from "vitest";
import {
  DEFAULT_EMPLOYEES,
  loadEmployees,
  purgeDefaultSeedEmployeesFromStorage,
  saveEmployees,
  sanitizeEmployeesStorageValue,
} from "@/lib/employeesStorage";
import { applyAuthoritativeSyncRows } from "@/lib/cloudSync";
import { ensureEmployeeFromPayrollRow } from "@/lib/payrollEmployeeEnsure";
import { repairEmployeeSalaries } from "@/lib/salaryRepair";
import { migratePlaintextPasswords } from "@/lib/passwordMigration";
import type { PayrollStoredRow } from "@/lib/payrollStorage";

const KEY = "erp_employees_v1";

describe("employee seed injection", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("does not return the five demo employees when storage is empty", () => {
    expect(loadEmployees(DEFAULT_EMPLOYEES)).toEqual([]);
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it("does not persist seeds during salary repair on an empty catalog", () => {
    const report = repairEmployeeSalaries();
    expect(report.scanned).toBe(0);
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it("does not persist seeds during password migration on an empty catalog", async () => {
    await migratePlaintextPasswords();
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it("creates a sheet employee without keeping the five demo rows", () => {
    const created = ensureEmployeeFromPayrollRow({
      id: "payrow_newcode",
      name: "نورا علي",
      code: "EMP-018",
      jobTitle: "محاسبة",
      baseSalary: "9000",
    } as PayrollStoredRow);
    expect(created?.id).toBe("EMP-018");
    const ids = loadEmployees([]).map((emp) => emp.id);
    expect(ids).toEqual(["EMP-018"]);
    expect(ids).not.toEqual(expect.arrayContaining(["EMP-001", "EMP-002", "EMP-003", "EMP-004", "EMP-005"]));
  });

  it("strips leftover seed rows from local storage without touching real staff", () => {
    saveEmployees([
      ...DEFAULT_EMPLOYEES,
      {
        id: "EMP-018",
        name: "موظف 18",
        department: "المحاسبة",
        position: "محاسب",
        phone: "01000000018",
        salary: "9500",
        joinDate: "2026-01-01",
        status: "active",
        salaryCode: "EMP-018",
      },
    ]);
    expect(purgeDefaultSeedEmployeesFromStorage()).toBe(true);
    expect(loadEmployees([]).map((emp) => emp.id)).toEqual(["EMP-018"]);
  });

  it("drops seed employees from a cloud KV payload before applying", () => {
    const real = {
      id: "EMP-018",
      name: "موظف 18",
      department: "المحاسبة",
      position: "محاسب",
      phone: "",
      salary: "12000",
      joinDate: "2026-01-01",
      status: "active",
    };
    const sanitized = JSON.parse(sanitizeEmployeesStorageValue(JSON.stringify([...DEFAULT_EMPLOYEES, real]))) as Array<{ id: string }>;
    expect(sanitized.map((emp) => emp.id)).toEqual(["EMP-018"]);

    applyAuthoritativeSyncRows([
      {
        storage_key: KEY,
        value: JSON.stringify([...DEFAULT_EMPLOYEES, real]),
        updated_at_ms: 1,
      },
    ]);
    expect(loadEmployees([]).map((emp) => emp.id)).toEqual(["EMP-018"]);
  });
});
