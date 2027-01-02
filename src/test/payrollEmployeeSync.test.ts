import { beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_EMPLOYEES, loadEmployees, saveEmployees } from "@/lib/employeesStorage";
import { currentPeriodKey, dedupePayrollRowsByEmployee, loadPayroll, markPayrollRowsRemoved, savePayroll, type PayrollStoredRow } from "@/lib/payrollStorage";
import {
  applyEmployeeToCurrentPayroll,
  syncMissingEmployeesToGooglePayroll,
  findEmployeeForPayrollRow,
  findPayrollRowForEmployee,
  linkPayrollRowToEmployee,
  normalizePayrollCode,
  payslipRowForEmployee,
  removeEmployeePayrollRow,
} from "@/lib/payrollEmployeeSync";
import { employeeAccountLabel, ensureEmployeeFromPayrollRow, syncSheetPayrollToEmployees } from "@/lib/payrollEmployeeEnsure";
import { loadPortalLogins, upsertPortalLogin } from "@/lib/portalLogins";
import { HR_RESET_FLAG_KEY, HR_RESET_PUSH_KEY, GOOGLE_PAYROLL_RESET_FLAG_KEY, applyMandatoryHrReset, applyMandatoryGooglePayrollReset, wipeHrOperationalData } from "@/lib/systemDataBackup";
import { loadGooglePayrollRun, loadGooglePayrollSettings, saveGooglePayrollRun, saveGooglePayrollSettings } from "@/lib/googlePayrollStorage";
import { loadPayrollRun, savePayrollRun } from "@/lib/payrollIslamStorage";
import { mergeSyncValues } from "@/lib/cloudSyncMerge";
import { applyRemoteSyncRows } from "@/lib/cloudSync";

function sheetRow(partial: Partial<PayrollStoredRow>): PayrollStoredRow {
  return {
    id: "payrow_imported",
    name: "أحمد محمد علي",
    code: "0001",
    baseSalary: "8000",
    incentives: "0",
    deductions: "0",
    extraIncentive: "0",
    extraDeduction: "0",
    tax: "0",
    insurance: "0",
    net: "0",
    ...partial,
  };
}

describe("payroll row links to employee by code", () => {
  beforeEach(() => {
    localStorage.clear();
    saveEmployees(DEFAULT_EMPLOYEES.map((emp) => (emp.id === "EMP-001" ? { ...emp, salaryCode: "0001" } : emp)));
    savePayroll([], currentPeriodKey());
  });

  it("treats 0001 and EMP-001 as the same person code", () => {
    expect(normalizePayrollCode("0001")).toBe("1");
    expect(normalizePayrollCode("001")).toBe("1");
    expect(normalizePayrollCode("EMP-001")).toBe("emp-1");
    expect(normalizePayrollCode("EMP-013")).toBe("emp-13");
    const candidates = ["0001", "EMP-001", "001"].map((value) =>
      ["1", "emp-1"].includes(normalizePayrollCode(value)),
    );
    expect(candidates.every(Boolean)).toBe(true);
  });

  it("finds the employee from a sheet row that only has the salary code", () => {
    const emp = findEmployeeForPayrollRow(sheetRow({ id: "payrow_x", code: "0001" }));
    expect(emp?.id).toBe("EMP-001");
  });

  it("finds the sheet row from the employee account by code", () => {
    const row = sheetRow({ baseSalary: "9000", allowance1: "500" });
    savePayroll([row], currentPeriodKey());
    const found = findPayrollRowForEmployee("EMP-001");
    expect(found?.id).toBe("payrow_imported");
    expect(found?.baseSalary).toBe("9000");
    expect(found?.allowance1).toBe("500");
  });

  it("does not list the employee twice when the sheet already has the same code", () => {
    savePayroll([sheetRow({ code: "0001", baseSalary: "9000" })], currentPeriodKey());
    const rows = loadPayroll(currentPeriodKey()).filter((r) => !r.isDemo);
    const sameCode = rows.filter((r) => r.id === "EMP-001" || r.id === "payrow_imported" || normalizePayrollCode(r.code) === "1");
    expect(sameCode).toHaveLength(1);
    expect(sameCode[0].id).toBe("payrow_imported");
  });

  it("drops the employee-file row when the same person is typed on the sheet", () => {
    const next = dedupePayrollRowsByEmployee([
      { ...sheetRow({ id: "EMP-001", code: "0001", name: "أحمد محمد علي", baseSalary: "1000" }) },
      { ...sheetRow({ id: "payrow_typed", code: "0001", name: "أحمد محمد علي", baseSalary: "9000" }) },
    ]);
    expect(next.some((r) => r.id === "EMP-001")).toBe(false);
    expect(next.some((r) => r.id === "payrow_typed")).toBe(true);
  });

  it("lets later sheet edits replace the employee card values", () => {
    savePayroll([
      { ...sheetRow({ id: "EMP-001", code: "0001", baseSalary: "1000", allowance1: "0" }) },
      { ...sheetRow({ id: "payrow_imported", code: "0001", baseSalary: "12000", allowance1: "750" }) },
    ], currentPeriodKey());
    const found = findPayrollRowForEmployee("EMP-001");
    expect(found?.id).toBe("payrow_imported");
    expect(found?.baseSalary).toBe("12000");
    expect(found?.allowance1).toBe("750");
  });

  it("shows admin sheet edits on the employee payslip by salary code", () => {
    savePayroll([sheetRow({ baseSalary: "11111", allowance1: "222" })], currentPeriodKey());
    const slip = payslipRowForEmployee("EMP-001");
    expect(slip?.id).toBe("payrow_imported");
    expect(slip?.baseSalary).toBe("11111");
    expect(slip?.allowance1).toBe("222");
  });

  it("uses the sheet EMP-013 row for the employee even if the file still has another code", () => {
    saveEmployees([
      ...DEFAULT_EMPLOYEES.filter((emp) => emp.id !== "EMP-027"),
      {
        id: "EMP-027",
        name: "محمد جمال",
        department: "المبيعات",
        position: "موظف",
        phone: "",
        salary: "1000",
        joinDate: "2024-01-01",
        status: "active",
        loginEmail: "gamy@gmail.com",
        salaryCode: "0001",
      },
    ]);
    savePayroll(
      [sheetRow({ id: "payrow_gamal", name: "محمد جمال", code: "EMP-013", baseSalary: "6400", allowance1: "300" })],
      currentPeriodKey(),
    );
    const found = findPayrollRowForEmployee("EMP-027");
    expect(found?.code).toBe("EMP-013");
    expect(found?.baseSalary).toBe("6400");
    const slip = payslipRowForEmployee("EMP-027");
    expect(slip?.code).toBe("EMP-013");
    const emp = loadEmployees(DEFAULT_EMPLOYEES).find((e) => e.id === "EMP-027" || e.loginEmail === "gamy@gmail.com");
    expect(emp?.salaryCode).toBe("EMP-013");
  });

  it("writes sheet salary and job back onto the employee file", () => {
    const row = sheetRow({ baseSalary: "9500", jobTitle: "مشرف مبيعات" });
    linkPayrollRowToEmployee(row);
    const emp = loadEmployees(DEFAULT_EMPLOYEES).find((e) => e.id === "EMP-001");
    expect(emp?.salary).toBe("9500");
    expect(emp?.position).toBe("مشرف مبيعات");
    expect(emp?.salaryCode).toBe("0001");
  });

  it("pushes later sheet number edits onto the employee payslip immediately", () => {
    savePayroll([sheetRow({ baseSalary: "1000", incentives: "10" })], currentPeriodKey());
    savePayroll([sheetRow({ baseSalary: "4500", incentives: "275", allowance1: "80" })], currentPeriodKey());
    const slip = payslipRowForEmployee("EMP-001");
    expect(slip?.baseSalary).toBe("4500");
    expect(slip?.incentives).toBe("275");
    expect(slip?.allowance1).toBe("80");
    const emp = loadEmployees(DEFAULT_EMPLOYEES).find((e) => e.id === "EMP-001");
    expect(emp?.salary).toBe("4500");
  });

  it("links a new EMP-015 sheet row to the employee page and portal by code even if the name differs", () => {
    saveEmployees([
      ...DEFAULT_EMPLOYEES.filter((emp) => emp.id !== "EMP-015"),
      {
        id: "EMP-015",
        name: "أنس شادي",
        department: "الإدارة",
        position: "مدير",
        phone: "",
        salary: "1000",
        joinDate: "2024-01-01",
        status: "active",
        loginEmail: "emp015@temna.online",
        salaryCode: "",
      },
    ]);
    savePayroll(
      [
        sheetRow({
          id: "payrow_emp015",
          name: "انوشادة",
          code: "EMP-015",
          jobTitle: "مدير",
          baseSalary: "50000",
          allowance1: "34000",
        }),
      ],
      currentPeriodKey(),
    );
    const emp = findEmployeeForPayrollRow({ id: "payrow_emp015", code: "EMP-015", name: "انوشادة" });
    expect(emp?.id).toBe("EMP-015");
    const found = findPayrollRowForEmployee("EMP-015");
    expect(found?.id).toBe("payrow_emp015");
    expect(found?.baseSalary).toBe("50000");
    const slip = payslipRowForEmployee("EMP-015");
    expect(slip?.baseSalary).toBe("50000");
    expect(slip?.allowance1).toBe("34000");
    const file = loadEmployees(DEFAULT_EMPLOYEES).find((item) => item.id === "EMP-015");
    expect(file?.salaryCode).toBe("EMP-015");
    expect(file?.salary).toBe("50000");
  });

  it("lets a sheet salary patch reach the employee account without waiting for a rematch", () => {
    const row = sheetRow({ id: "payrow_live", code: "0001", name: "أحمد محمد علي", baseSalary: "3333", incentives: "44" });
    linkPayrollRowToEmployee(row);
    const slip = payslipRowForEmployee("EMP-001");
    expect(slip?.baseSalary).toBe("3333");
    expect(slip?.incentives).toBe("44");
  });

  it("copies EMP-018 sheet salary 9500 onto the employee file and reapplies when unchanged", () => {
    saveEmployees([
      {
        id: "EMP-018",
        name: "موظف 18",
        department: "المحاسبة",
        position: "محاسب",
        phone: "",
        salary: "8000",
        joinDate: "2026-01-01",
        status: "active",
        salaryCode: "EMP-018",
      },
    ]);
    const row = sheetRow({
      id: "payrow_018",
      code: "EMP-018",
      name: "موظف 18",
      jobTitle: "محاسب أول",
      baseSalary: "9500",
    });
    syncSheetPayrollToEmployees([row]);
    expect(loadEmployees([]).find((emp) => emp.id === "EMP-018")?.salary).toBe("9500");
    expect(loadEmployees([]).find((emp) => emp.id === "EMP-018")?.position).toBe("محاسب أول");
    saveEmployees(
      loadEmployees([]).map((emp) => (emp.id === "EMP-018" ? { ...emp, salary: "8000" } : emp)),
    );
    syncSheetPayrollToEmployees([{ ...row, computed: { baseSalary: "9500" } }]);
    expect(loadEmployees([]).find((emp) => emp.id === "EMP-018")?.salary).toBe("9500");
  });

  it("keeps EMP-018 sheet salary 9500 when a stale cloud employee list arrives", async () => {
    saveEmployees([
      {
        id: "EMP-018",
        name: "موظف 18",
        department: "المحاسبة",
        position: "محاسب",
        phone: "",
        salary: "8000",
        joinDate: "2026-01-01",
        status: "active",
        salaryCode: "EMP-018",
      },
    ]);
    await syncSheetPayrollToEmployees([
      sheetRow({
        id: "payrow_018",
        code: "EMP-018",
        name: "موظف 18",
        jobTitle: "محاسب أول",
        baseSalary: "9500",
      }),
    ]);
    expect(loadEmployees([]).find((emp) => emp.id === "EMP-018")?.salary).toBe("9500");
    applyRemoteSyncRows([
      {
        storage_key: "erp_employees_v1",
        value: JSON.stringify([
          {
            id: "EMP-018",
            name: "موظف 18",
            department: "المحاسبة",
            position: "محاسب",
            phone: "",
            salary: "8000",
            joinDate: "2026-01-01",
            status: "active",
            salaryCode: "EMP-018",
          },
        ]),
        updated_at_ms: Date.now() - 60_000,
      },
    ]);
    expect(loadEmployees([]).find((emp) => emp.id === "EMP-018")?.salary).toBe("9500");
  });

  it("creates or renames the employee in the accounts list from the sheet code", () => {
    const created = ensureEmployeeFromPayrollRow(
      sheetRow({ id: "payrow_newcode", name: "نورا علي", code: "EMP-018", jobTitle: "محاسبة" }),
    );
    expect(created?.id).toBe("EMP-018");
    expect(created?.name).toBe("نورا علي");
    expect(created?.salaryCode).toBe("EMP-018");
    expect(employeeAccountLabel(created!)).toBe("نورا علي — EMP-018");
    const renamed = ensureEmployeeFromPayrollRow(
      sheetRow({ id: "payrow_newcode", name: "نورا محمد علي", code: "EMP-018" }),
    );
    expect(renamed?.name).toBe("نورا محمد علي");
    expect(loadEmployees(DEFAULT_EMPLOYEES).find((emp) => emp.id === "EMP-018")?.name).toBe("نورا محمد علي");
  });

  it("removes the payroll sheet row that matches the employee code", () => {
    saveEmployees([
      {
        id: "EMP-012",
        name: "صف 12",
        department: "المبيعات",
        position: "بائع",
        phone: "010",
        salary: "1000",
        joinDate: "2026-01-01",
        status: "active",
        salaryCode: "EMP-012",
      },
    ]);
    savePayroll(
      [
        sheetRow({ id: "payrow_keep", code: "EMP-099", name: "يبقى" }),
        sheetRow({ id: "payrow_012", code: "EMP-012", name: "صف 12", baseSalary: "1000" }),
      ],
      currentPeriodKey(),
    );
    removeEmployeePayrollRow({ id: "EMP-012", name: "صف 12", salaryCode: "EMP-012" });
    const rows = loadPayroll(currentPeriodKey()).filter((row) => !row.isDemo);
    expect(rows.some((row) => row.id === "payrow_012" || row.code === "EMP-012" || row.id === "EMP-012")).toBe(false);
    expect(rows.some((row) => row.id === "payrow_keep")).toBe(true);
  });

  it("adds a new employee as the last payroll row with their entered data", () => {
    saveEmployees([
      {
        id: "EMP-020",
        name: "موظف جديد",
        department: "المبيعات",
        position: "محاسب",
        phone: "010111",
        salary: "4500",
        joinDate: "2026-09-01",
        status: "active",
        salaryCode: "EMP-020",
      },
    ]);
    savePayroll([sheetRow({ id: "payrow_old", code: "0099", name: "قديم" })], currentPeriodKey());
    const emp = loadEmployees([]).find((item) => item.id === "EMP-020");
    expect(emp).toBeTruthy();
    applyEmployeeToCurrentPayroll(emp!);
    const rows = loadPayroll(currentPeriodKey()).filter((row) => !row.isDemo);
    const added = rows[rows.length - 1];
    expect(added.name).toBe("موظف جديد");
    expect(added.code).toBe("EMP-020");
    expect(added.jobTitle).toBe("محاسب");
    expect(added.baseSalary).toBe("4500");
    expect(rows.filter((row) => row.code === "EMP-020" || row.id === "EMP-020")).toHaveLength(1);
  });

  it("writes a sheet name change onto the employee page and portal account", () => {
    upsertPortalLogin({
      employeeId: "EMP-001",
      employeeName: "أحمد محمد علي",
      loginEmail: "ahmed@temna.online",
      loginPasswordHash: "hash",
    });
    linkPayrollRowToEmployee(
      sheetRow({ id: "payrow_live", code: "0001", name: "أحمد الجديد", baseSalary: "4100", jobTitle: "مشرف" }),
    );
    const emp = loadEmployees(DEFAULT_EMPLOYEES).find((item) => item.id === "EMP-001");
    expect(emp?.name).toBe("أحمد الجديد");
    expect(emp?.salary).toBe("4100");
    expect(emp?.position).toBe("مشرف");
    expect(loadPortalLogins().find((row) => row.employeeId === "EMP-001")?.employeeName).toBe("أحمد الجديد");
    expect(payslipRowForEmployee("EMP-001")?.baseSalary).toBe("4100");
  });

  it("brings a deleted employee code back after it is entered again from employees", () => {
    const key = currentPeriodKey();
    saveEmployees([
      {
        id: "EMP-012",
        name: "صف 12",
        department: "المبيعات",
        position: "بائع",
        phone: "010",
        salary: "2700",
        joinDate: "2026-01-01",
        status: "active",
        salaryCode: "012",
      },
    ]);
    savePayroll([sheetRow({ id: "payrow_012", code: "012", name: "صف 12", baseSalary: "2700" })], key);
    markPayrollRowsRemoved(key, ["payrow_012", "012", "EMP-012"]);
    expect(loadPayroll(key).some((row) => row.code === "012" || row.id === "payrow_012")).toBe(false);
    const emp = loadEmployees([]).find((item) => item.id === "EMP-012");
    expect(emp).toBeTruthy();
    applyEmployeeToCurrentPayroll(emp!);
    const rows = loadPayroll(key).filter((row) => !row.isDemo);
    expect(rows.some((row) => row.code === "012" || row.id === "EMP-012" || row.id === "payrow_012")).toBe(true);
  });

  it("creates the google payroll run when a new employee is added from employees", () => {
    const key = currentPeriodKey();
    const emp = {
      id: "EMP-077",
      name: "موظف من الملف",
      department: "الحسابات",
      position: "محاسب",
      phone: "011",
      salary: "6400",
      joinDate: "2026-02-01",
      status: "active" as const,
      salaryCode: "077",
    };
    saveEmployees([emp]);
    applyEmployeeToCurrentPayroll(emp);
    expect(loadPayroll(key).some((row) => row.id === "EMP-077" && row.code === "EMP-077")).toBe(true);
    expect(loadGooglePayrollRun(key)?.rows.some((row) => row.code === "EMP-077" && row.employeeId === "EMP-077")).toBe(true);
    expect(loadEmployees([]).find((row) => row.id === "EMP-077")?.salary).toBe("6400");
  });

  it("adds a cloud-synced employee into google payroll on the other device", () => {
    const key = currentPeriodKey();
    saveEmployees([
      {
        id: "EMP-201",
        name: "تجربة تمنة",
        department: "المبيعات",
        position: "مندوب",
        phone: "010",
        salary: "3000",
        joinDate: "2026-10-01",
        status: "active",
        salaryCode: "0201",
      },
    ]);
    expect(loadGooglePayrollRun(key)?.rows.some((row) => row.employeeId === "EMP-201")).toBeFalsy();
    expect(syncMissingEmployeesToGooglePayroll(key)).toBe(1);
    expect(loadGooglePayrollRun(key)?.rows.some((row) => row.employeeId === "EMP-201" && row.code === "EMP-201")).toBe(true);
    expect(syncMissingEmployeesToGooglePayroll(key)).toBe(0);
  });

  it("unlocks an approved payroll 1 run and writes the employee plus google row", () => {
    const key = currentPeriodKey();
    savePayrollRun({ periodKey: key, status: "approved", rows: [], audit: [] });
    saveGooglePayrollRun({ periodKey: key, status: "review", syncVersion: 1, syncStatus: "SYNCED", rows: [] });
    const emp = {
      id: "EMP-088",
      name: "موظف جديد 88",
      department: "المبيعات",
      position: "بائع",
      phone: "010",
      salary: "5000",
      joinDate: "2026-01-01",
      status: "active" as const,
      salaryCode: "088",
    };
    saveEmployees([...loadEmployees([]), emp]);
    applyEmployeeToCurrentPayroll(emp);
    expect(loadPayrollRun(key)?.status).toBe("review");
    expect(loadPayroll(key).some((row) => row.code === "088" || row.id === "EMP-088")).toBe(true);
    expect(loadGooglePayrollRun(key)?.rows.some((row) => row.code === "088" || row.employeeId === "EMP-088")).toBe(true);
  });

  it("mandatory google payroll reset clears leftover sheet rows and wins over cloud", () => {
    const key = currentPeriodKey();
    saveGooglePayrollRun({
      periodKey: key,
      status: "review",
      syncVersion: 4,
      syncStatus: "SYNCED",
      spreadsheetId: "OLD-SHEET",
      rows: [{ employeeId: "EMP-001", payrollRowId: "grow_old", id: "EMP-001", name: "قديم", code: "0001", baseSalary: "0" } as never],
    });
    expect(applyMandatoryGooglePayrollReset()).toBe(true);
    expect(applyMandatoryGooglePayrollReset()).toBe(false);
    expect(loadGooglePayrollRun(key)).toBeNull();
    const merged = mergeSyncValues(
      localStorage.getItem("erp_google_payroll_v1"),
      JSON.stringify({ [key]: { periodKey: key, rows: [{ employeeId: "EMP-001" }] } }),
      "erp_google_payroll_v1",
      {},
      "right",
    );
    expect(JSON.parse(merged || "{}")).toEqual({});
    expect(localStorage.getItem(GOOGLE_PAYROLL_RESET_FLAG_KEY)).toBe("1");
  });

  it("mandatory reset keeps employees empty when cloud still has the old roster", () => {
    saveEmployees(DEFAULT_EMPLOYEES);
    savePayroll([sheetRow({ id: "payrow_old", code: "012", name: "محمد است" })], currentPeriodKey());
    expect(applyMandatoryHrReset()).toBe(true);
    expect(applyMandatoryHrReset()).toBe(false);
    expect(loadEmployees([]).length).toBe(0);
    const merged = mergeSyncValues(
      localStorage.getItem("erp_employees_v1"),
      JSON.stringify(DEFAULT_EMPLOYEES),
      "erp_employees_v1",
      {},
      "right",
    );
    expect(JSON.parse(merged || "[]")).toEqual([]);
    expect(loadPayroll(currentPeriodKey()).filter((row) => !row.isDemo)).toHaveLength(0);
    const fresh = {
      id: "EMP-001",
      name: "موظف جديد",
      department: "المبيعات",
      position: "بائع",
      phone: "010",
      salary: "5000",
      joinDate: "2026-01-01",
      status: "active" as const,
      salaryCode: "001",
    };
    saveEmployees([fresh]);
    applyEmployeeToCurrentPayroll(fresh);
    expect(loadEmployees([]).some((row) => row.id === "EMP-001")).toBe(true);
    expect(loadPayroll(currentPeriodKey()).some((row) => row.code === "001" || row.id === "EMP-001")).toBe(true);
  });

  it("does not resurrect old payroll after wipe when merging cloud", () => {
    wipeHrOperationalData();
    localStorage.setItem(HR_RESET_FLAG_KEY, "1");
    localStorage.setItem(HR_RESET_PUSH_KEY, "pending");
    const mergedRuns = mergeSyncValues(
      localStorage.getItem("erp_payroll_runs_v1") || "{}",
      JSON.stringify({
        "2026-01": { periodKey: "2026-01", status: "paid", rows: [{ id: "old", name: "قديم" }], audit: [] },
      }),
      "erp_payroll_runs_v1",
      {},
      "right",
    );
    const mergedEmployees = mergeSyncValues(
      localStorage.getItem("erp_employees_v1") || "[]",
      JSON.stringify([{ id: "EMP-OLD", name: "قديم" }]),
      "erp_employees_v1",
      {},
      "right",
    );
    expect(JSON.parse(mergedRuns || "{}")).toEqual({});
    expect(JSON.parse(mergedEmployees || "[]")).toEqual([]);
    expect(loadEmployees([]).length).toBe(0);
    expect(loadPayroll(currentPeriodKey()).filter((row) => !row.isDemo)).toHaveLength(0);
    localStorage.removeItem(HR_RESET_FLAG_KEY);
    localStorage.removeItem(HR_RESET_PUSH_KEY);
  });

  it("zeros HR operational data and keeps google connection settings", () => {
    saveEmployees(DEFAULT_EMPLOYEES);
    savePayroll([sheetRow({ id: "payrow_wipe", code: "0001", name: "أحمد محمد علي" })], currentPeriodKey());
    saveGooglePayrollSettings({
      connected: true,
      email: "hr@temna.online",
      autoSync: false,
      autoSyncMinutes: 5,
    });
    localStorage.setItem("erp_payroll_islam_settings_v1", JSON.stringify({ insuredMin: 2000 }));
    wipeHrOperationalData();
    expect(loadEmployees([]).length).toBe(0);
    expect(loadPayroll(currentPeriodKey()).filter((row) => !row.isDemo)).toHaveLength(0);
    expect(loadPortalLogins()).toHaveLength(0);
    expect(loadGooglePayrollRun(currentPeriodKey())).toBeNull();
    expect(loadGooglePayrollSettings().connected).toBe(true);
    expect(loadGooglePayrollSettings().email).toBe("hr@temna.online");
    expect(JSON.parse(localStorage.getItem("erp_payroll_islam_settings_v1") || "{}").insuredMin).toBe(2000);
  });
});
