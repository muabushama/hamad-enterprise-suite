import { beforeEach, describe, expect, it } from "vitest";
import {
  formulaForGoogleColumn,
  googleColumnIndex,
  googlePayrollColumns,
  isLegacyGoogleFormula,
  isStaleGoogleComputedFormula,
  mapHeadersToKeys,
  requiredGoogleColumnKeys,
} from "@/lib/googlePayrollColumns";
import { detectGoogleConflicts, previewGoogleSync, rowContentHash, runRowsHash, applyGoogleFieldChoices } from "@/lib/googlePayrollDiff";
import { applyGoogleRowsToMainPayroll, assertCanForcePull, canMutateGooglePayroll, confirmedGoogleDeletes, extraDuplicateSheetRows, importGooglePayrollXlsx } from "@/lib/googlePayrollSync";
import { uniqueRowsByPayrollIdentity } from "@/lib/payrollRowMatch";
import { googleSheetsOpenUrl, parseGoogleSpreadsheetId } from "@/lib/googlePayrollApi";
import { buildGoogleDataRows, parseGoogleGrid, parseGooglePayrollXlsx, stripLegacyGoogleFormulas } from "@/lib/googlePayrollSheet";
import { alignGooglePayrollCodesFromEmployees, seedGooglePayrollRows, buildGoogleRowsFromEmployees, ensureGooglePayrollRun, isWipedGoogleSpreadsheet, loadGooglePayrollRun, publishGooglePayrollLive, saveGooglePayrollRun, wipeGooglePayrollSection, type GooglePayrollRow } from "@/lib/googlePayrollStorage";
import { loadPayrollRun, savePayrollRun } from "@/lib/payrollIslamStorage";
import { parsePayrollJsonNumber } from "@/lib/islamPayrollEngine";
import { statutoryFormulaFor } from "@/lib/payrollSheetLayout";
import { DEFAULT_EMPLOYEES, loadEmployees, saveEmployees } from "@/lib/employeesStorage";
import { currentPeriodKey, isPayrollIdentityRemoved, loadPayroll, markPayrollRowsRemoved, savePayroll } from "@/lib/payrollStorage";
import { payslipRowForEmployee } from "@/lib/payrollEmployeeSync";
import * as XLSX from "xlsx";

function row(partial: Partial<GooglePayrollRow>): GooglePayrollRow {
  return {
    id: partial.employeeId || "E1",
    name: "موظف",
    code: "EMP-001",
    baseSalary: "8000",
    incentives: "0",
    deductions: "0",
    extraIncentive: "0",
    extraDeduction: "0",
    tax: "0",
    insurance: "0",
    net: "8000",
    employeeId: "E1",
    payrollRowId: "grow_1",
    ...partial,
  };
}

describe("google payroll mapping and sync", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("maps columns by column_key not by letter or header text", () => {
    const cols = googlePayrollColumns();
    const salaryIndex = googleColumnIndex("baseSalary", cols);
    expect(salaryIndex).toBeGreaterThan(1);
    expect(cols[salaryIndex].key).toBe("baseSalary");
    const renamed = mapHeadersToKeys(["كود", "الصافي", "أساسي"], ["code", "net", "baseSalary"]);
    expect(renamed).toEqual(["code", "net", "baseSalary"]);
    const moved = mapHeadersToKeys(["صافي المرتب", "اسم الموظف"], ["net", "name"]);
    expect(moved[0]).toBe("net");
    expect(requiredGoogleColumnKeys()).toContain("employee_id");
  });

  it("keeps formulas as formulas and reads effective values", () => {
    const formula = formulaForGoogleColumn("net", 7);
    expect(formula?.startsWith("=")).toBe(true);
    expect(formula).toContain("7");
    const parsed = parseGoogleGrid({
      headers: ["employee_id", "payroll_row_id", "code", "name", "baseSalary", "net"],
      keyRow: ["employee_id", "payroll_row_id", "code", "name", "baseSalary", "net"],
      periodKey: "2026-09",
      rows: [
        [
          { input: "E9", effective: "E9" },
          { input: "grow_9", effective: "grow_9" },
          { input: "015", effective: "015" },
          { input: "سامي", effective: "سامي" },
          { input: "9000", effective: "9000" },
          { input: "=K7+J7", formula: "=K7+J7", effective: "3400" },
        ],
      ],
    });
    expect(parsed.rows[0].employeeId).toBe("E9");
    expect(parsed.rows[0].formulas?.net).toBe("=K7+J7");
    expect(parsed.rows[0].computed?.net).toBe("3400");
    expect(parsed.missingRequiredColumns).toEqual([]);
  });

  it("does not create an employee from an unlinked google row", () => {
    const preview = previewGoogleSync(
      [row({ employeeId: "E1" })],
      [row({ employeeId: "", payrollRowId: "grow_new", name: "صف جديد" })],
    );
    expect(preview.missingEmployeeIds.length).toBeGreaterThan(0);
    expect(preview.addedRows).toBe(0);
  });

  it("detects conflicts instead of picking a random salary", () => {
    const last = [row({ baseSalary: "8000" })];
    const system = [row({ baseSalary: "9000" })];
    const google = [row({ baseSalary: "9500" })];
    const conflicts = detectGoogleConflicts(system, google, last);
    expect(conflicts.some((c) => c.field === "baseSalary" && c.systemValue === "9000" && c.googleValue === "9500")).toBe(true);
  });

  it("does not treat an identical push as a new pull change", () => {
    const rows = [row({ baseSalary: "9000", bonuses: "1500" })];
    expect(runRowsHash(rows)).toBe(runRowsHash(rows));
    expect(rowContentHash(rows[0])).toBe(rowContentHash({ ...rows[0] }));
  });

  it("keeps approve/pay separate from sync status", () => {
    expect(canMutateGooglePayroll({ periodKey: "2026-09", status: "draft", syncVersion: 1, syncStatus: "SYNCED", rows: [] })).toBe(true);
    expect(canMutateGooglePayroll({ periodKey: "2026-09", status: "approved", syncVersion: 1, syncStatus: "SYNCED", rows: [] })).toBe(false);
    expect(() => assertCanForcePull({ periodKey: "2026-09", status: "paid", syncVersion: 1, syncStatus: "SYNCED", rows: [] })).toThrow(/بعد الصرف/);
  });

  it("flags a missing required column before financial sync", () => {
    const parsed = parseGoogleGrid({
      headers: ["الاسم"],
      keyRow: ["name"],
      periodKey: "2026-09",
      rows: [[{ input: "علي", effective: "علي" }]],
    });
    expect(parsed.missingRequiredColumns).toEqual(expect.arrayContaining(["employee_id", "baseSalary"]));
    expect(parsed.missingRequiredColumns).not.toContain("net");
  });

  it("drops leftover google rows that only have hidden ids", () => {
    const cols = googlePayrollColumns();
    const ghost = cols.map((col) => {
      if (col.key === "employee_id") return { input: "EMP-010", effective: "EMP-010" };
      if (col.key === "payroll_row_id") return { input: "grow_ghost", effective: "grow_ghost" };
      return { input: "", effective: "" };
    });
    const filled = cols.map((col) => {
      if (col.key === "employee_id") return { input: "EMP-642749", effective: "EMP-642749" };
      if (col.key === "code") return { input: "EMP-642749", effective: "EMP-642749" };
      if (col.key === "name") return { input: "محمد جمال", effective: "محمد جمال" };
      return { input: "", effective: "" };
    });
    const parsed = parseGoogleGrid({
      headers: cols.map((col) => col.label),
      keyRow: cols.map((col) => col.key),
      periodKey: "2026-09",
      rows: [filled, ghost],
    });
    expect(parsed.rows).toHaveLength(1);
    expect(parsed.rows[0].code).toBe("EMP-642749");
  });

  it("starts an empty google run instead of seeding leftover employees", () => {
    const periodKey = currentPeriodKey();
    savePayroll([], periodKey);
    saveEmployees([
      {
        id: "EMP-077",
        name: "موظف من الملف",
        department: "الحسابات",
        position: "محاسب",
        phone: "011",
        salary: "6400",
        joinDate: "2026-02-01",
        status: "active",
        salaryCode: "077",
      },
    ]);
    const run = ensureGooglePayrollRun(periodKey);
    expect(run.rows).toHaveLength(0);
  });

  it("replaces google payroll codes with the employee system id and keeps pay numbers", () => {
    const periodKey = currentPeriodKey();
    saveEmployees([
      {
        id: "EMP-020",
        name: "امل تجربي",
        department: "المبيعات",
        position: "مندوب",
        phone: "010",
        salary: "47000",
        joinDate: "2026-10-01",
        status: "active",
        salaryCode: "0201",
      },
    ]);
    saveGooglePayrollRun({
      periodKey,
      status: "review",
      syncVersion: 1,
      syncStatus: "SYNCED",
      rows: [
        row({
          employeeId: "EMP-020",
          payrollRowId: "grow_aml",
          code: "0201",
          name: "امل تجربي",
          baseSalary: "47000",
          bonuses: "25000",
          net: "53800",
        }),
      ],
    });
    expect(alignGooglePayrollCodesFromEmployees(periodKey)).toBe(1);
    const aligned = loadGooglePayrollRun(periodKey)?.rows[0];
    expect(aligned?.code).toBe("EMP-020");
    expect(aligned?.employeeId).toBe("EMP-020");
    expect(aligned?.name).toBe("امل تجربي");
    expect(aligned?.baseSalary).toBe("47000");
    expect(aligned?.bonuses).toBe("25000");
    expect(alignGooglePayrollCodesFromEmployees(periodKey)).toBe(0);
  });

  it("wipes leftover google payroll rows so a deleted employee cannot return", () => {
    const periodKey = currentPeriodKey();
    saveEmployees([
      {
        id: "EMP-001",
        name: "عبدالله السبكي",
        department: "المبيعات",
        position: "مندوب",
        phone: "010",
        salary: "0",
        joinDate: "2026-01-01",
        status: "active",
        salaryCode: "0001",
      },
    ]);
    saveGooglePayrollRun({
      periodKey,
      status: "review",
      syncVersion: 3,
      syncStatus: "SYNCED",
      spreadsheetId: "OLD-SABKI-SHEET",
      rows: [
        row({
          employeeId: "EMP-001",
          payrollRowId: "grow_sabki",
          code: "0001",
          name: "عبدالله السبكي",
          baseSalary: "0",
        }),
      ],
    });
    const wiped = wipeGooglePayrollSection();
    expect(wiped.employeeIds).toContain("EMP-001");
    expect(loadGooglePayrollRun(periodKey)).toBeNull();
    expect(loadEmployees([]).some((emp) => emp.id === "EMP-001" || emp.name.includes("السبكي"))).toBe(false);
    expect(isWipedGoogleSpreadsheet("OLD-SABKI-SHEET")).toBe(true);
    applyGoogleRowsToMainPayroll(periodKey, [
      row({ employeeId: "EMP-001", payrollRowId: "grow_back", code: "0001", name: "عبدالله السبكي", baseSalary: "9000" }),
    ]);
    expect(loadPayroll(periodKey).some((item) => item.id === "EMP-001" || item.code === "0001")).toBe(false);
    expect(loadEmployees([]).some((emp) => emp.id === "EMP-001")).toBe(false);
    expect(ensureGooglePayrollRun(periodKey).rows).toHaveLength(0);
  });

  it("seeds a new google run from saved sheet rows only", () => {
    saveEmployees(DEFAULT_EMPLOYEES);
    const periodKey = currentPeriodKey();
    savePayroll(
      [
        {
          id: "EMP-001",
          name: "أحمد محمد علي",
          code: "0001",
          baseSalary: "8000",
          incentives: "0",
          deductions: "0",
          extraIncentive: "0",
          extraDeduction: "0",
          tax: "0",
          insurance: "0",
          net: "8000",
        },
      ],
      periodKey,
    );
    const seeded = seedGooglePayrollRows(periodKey);
    expect(seeded).toHaveLength(1);
    expect(seeded[0].employeeId).toBe("EMP-001");
  });

  it("extracts a spreadsheet id from a full google sheets link", () => {
    const id = "1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms";
    expect(parseGoogleSpreadsheetId(`https://docs.google.com/spreadsheets/d/${id}/edit#gid=0`)).toBe(id);
    expect(parseGoogleSpreadsheetId(`https://docs.google.com/spreadsheets/d/${id}/edit?usp=sharing`)).toBe(id);
    expect(parseGoogleSpreadsheetId(id)).toBe(id);
    expect(parseGoogleSpreadsheetId("https://example.com")).toBe("");
    expect(googleSheetsOpenUrl(id)).toContain(id);
  });

  it("lets a google save overwrite name and salary even while the run is in review", () => {
    const system = [row({ employeeId: "E1", name: "قديم", baseSalary: "8000", code: "EMP-001" })];
    const google = [row({ employeeId: "E1", name: "سام محمد", baseSalary: "17600", code: "EMP-001", net: "14900" })];
    const next = applyGoogleFieldChoices(system, google, {});
    expect(next[0].name).toBe("سام محمد");
    expect(next[0].baseSalary).toBe("17600");
    expect(next[0].net).toBe("14900");
  });

  it("applies a google save onto payroll 1 and the employee file immediately", () => {
    saveEmployees(DEFAULT_EMPLOYEES.map((emp) => (emp.id === "EMP-001" ? { ...emp, salaryCode: "0001" } : emp)));
    const periodKey = currentPeriodKey();
    savePayroll(
      [
        {
          id: "payrow_g1",
          name: "أحمد محمد علي",
          code: "0001",
          baseSalary: "8000",
          incentives: "0",
          deductions: "0",
          extraIncentive: "0",
          extraDeduction: "0",
          tax: "0",
          insurance: "0",
          net: "8000",
        },
      ],
      periodKey,
    );
    applyGoogleRowsToMainPayroll(periodKey, [
      row({
        employeeId: "EMP-001",
        payrollRowId: "payrow_g1",
        code: "0001",
        name: "أحمد محمد علي",
        baseSalary: "12000",
        bonuses: "500",
        net: "12500",
        computed: { net: "12500", baseSalary: "12000" },
      }),
    ]);
    const sheet = loadPayroll(periodKey).find((item) => item.code === "0001" || item.id === "payrow_g1");
    expect(sheet?.baseSalary).toBe("12000");
    expect(sheet?.net).toBe("12500");
    expect(payslipRowForEmployee("EMP-001")?.baseSalary).toBe("12000");
    expect(loadEmployees(DEFAULT_EMPLOYEES).find((emp) => emp.id === "EMP-001")?.salary).toBe("12000");
  });

  function googleFormatXlsx(dataRows: string[][]): ArrayBuffer {
    const headers = [
      "employee_id",
      "payroll_row_id",
      "الكود",
      "الاسم",
      "الوظيفة",
      "الراتب الأساسي للعامل (صافي)",
      "بدلات",
      "الصافي المنصرف",
    ];
    const keys = ["employee_id", "payroll_row_id", "code", "name", "jobTitle", "baseSalary", "allowance1", "net"];
    const aoa = [headers, keys, ...dataRows];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "المرتبات");
    return XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
  }

  it("parses a google-format payroll xlsx with a key row", () => {
    const buffer = googleFormatXlsx([
      ["EMP-642748", "grow_1", "EMP-642748", "سالم محمد", "عامل", "200", "200", "14900"],
    ]);
    const parsed = parseGooglePayrollXlsx(buffer, "2026-09");
    expect(parsed.rows).toHaveLength(1);
    expect(parsed.rows[0].name).toBe("سالم محمد");
    expect(parsed.rows[0].code).toBe("EMP-642748");
    expect(parsed.rows[0].baseSalary).toBe("200");
    expect(parsed.rows[0].allowance1).toBe("200");
    expect(parsed.rows[0].net).toBe("14900");
  });

  it("uploads an xlsx onto payroll 2, links employees by code, and replaces other period rows", async () => {
    saveEmployees(DEFAULT_EMPLOYEES.map((emp) => (emp.id === "EMP-001" ? { ...emp, salaryCode: "0001" } : emp)));
    const periodKey = currentPeriodKey();
    const buffer = googleFormatXlsx([
      ["EMP-001", "grow_keep", "0001", "أحمد محمد علي", "مندوب مبيعات", "17600", "300", "14900"],
      ["EMP-642748", "grow_new", "EMP-642748", "سالم محمد", "عامل", "200", "200", "0"],
    ]);
    const result = await importGooglePayrollXlsx(periodKey, buffer, "tester");
    expect(result.run.rows).toHaveLength(2);
    const ahmed = result.run.rows.find((item) => item.employeeId === "EMP-001");
    expect(ahmed?.baseSalary).toBe("17600");
    expect(ahmed?.code).toBe("0001");
    const salem = result.run.rows.find((item) => item.name === "سالم محمد");
    expect(salem?.employeeId).toBe("EMP-642748");
    const sheet = loadPayroll(periodKey);
    expect(sheet.some((item) => item.id === "EMP-002")).toBe(false);
    expect(sheet.find((item) => item.id === "EMP-001")?.baseSalary).toBe("17600");
    expect(sheet.find((item) => item.id === "EMP-642748")?.name).toBe("سالم محمد");
    expect(loadEmployees(DEFAULT_EMPLOYEES).find((emp) => emp.id === "EMP-001")?.salary).toBe("17600");
    expect(loadEmployees(DEFAULT_EMPLOYEES).some((emp) => emp.id === "EMP-642748")).toBe(true);
  });

  it("writes google formulas against the real sheet letters including hidden id columns", () => {
    const net = formulaForGoogleColumn("net", 3) || "";
    expect(net.startsWith("=")).toBe(true);
    expect(net).toContain("N3");
    expect(net).toContain("Y3");
    expect(net).toContain("IFERROR");
    const allowances = formulaForGoogleColumn("totalSalaryAllowances", 3) || "";
    expect(allowances).toContain("G3");
    expect(allowances).toContain("M3");
    const martyrs = formulaForGoogleColumn("martyrsWage", 3) || "";
    expect(martyrs).toContain("N3");
    expect(martyrs).toContain("5/10000");
    const tax = formulaForGoogleColumn("monthlyIncomeTax", 3) || "";
    expect(tax).toContain("/12");
    expect(tax).toContain("IFERROR");
    expect(tax).toContain("SUBSTITUTE");
    expect(isStaleGoogleComputedFormula("net", 3, "=N3-Y3")).toBe(true);
    expect(isStaleGoogleComputedFormula("monthlyIncomeTax", 3, formulaForGoogleColumn("monthlyIncomeTax", 3) || "")).toBe(false);
    expect(isLegacyGoogleFormula("net", 3, "=L3-W3")).toBe(true);
    expect(isLegacyGoogleFormula("net", 3, "=N3-Y3")).toBe(false);
    expect(isLegacyGoogleFormula("net", 3, "=A3*2")).toBe(false);
  });

  it("writes annual tax as a json number so google DIVIDE is not given text", () => {
    expect(parsePayrollJsonNumber("12187.48")).toBe(12187.48);
    expect(parsePayrollJsonNumber("EMP-642749")).toBeNull();
    expect(parsePayrollJsonNumber("015")).toBeNull();
    const uncoercedTax = statutoryFormulaFor("monthlyIncomeTax", googlePayrollColumns(), 3, true);
    expect(uncoercedTax).toMatch(/^=[A-Z]+3\/12$/);
    expect(isStaleGoogleComputedFormula("monthlyIncomeTax", 3, uncoercedTax || "")).toBe(true);
    const data = buildGoogleDataRows([row({ annualTax: "12187.48" })]);
    const annualIdx = googleColumnIndex("annualTax");
    const taxIdx = googleColumnIndex("monthlyIncomeTax");
    expect(data[0][annualIdx]).toBe(12187.48);
    expect(String(data[0][taxIdx])).toContain("IFERROR");
    expect(String(data[0][taxIdx])).toContain("/12");
    const stripped = stripLegacyGoogleFormulas([row({ formulas: { monthlyIncomeTax: uncoercedTax || "" } })]);
    expect(stripped.repaired).toBe(true);
    expect(stripped.rows[0].formulas?.monthlyIncomeTax).toBeUndefined();
    expect(String(buildGoogleDataRows(stripped.rows)[0][taxIdx])).toContain("IFERROR");
  });

  it("keeps the sheet numbers in payroll 1 instead of recomputing them", () => {
    saveEmployees(DEFAULT_EMPLOYEES.map((emp) => (emp.id === "EMP-001" ? { ...emp, salaryCode: "0001" } : emp)));
    const periodKey = currentPeriodKey();
    const sheetRow = row({
      employeeId: "EMP-001",
      payrollRowId: "grow_keep",
      code: "0001",
      name: "أحمد محمد علي",
      baseSalary: "200",
      allowance1: "200",
      net: "14900",
      computed: {
        baseSalary: "200",
        allowance1: "200",
        totalExtra: "3100",
        totalSalaryAllowances: "200",
        totalDeductedPlusExtra: "2900",
        martyrsWage: "0",
        net: "14900",
      },
    });
    applyGoogleRowsToMainPayroll(periodKey, [sheetRow], { replace: true });
    const stored = loadPayroll(periodKey).find((item) => item.id === "EMP-001");
    expect(stored?.net).toBe("14900");
    expect(stored?.totalExtra).toBe("3100");
    expect(stored?.totalDeductedPlusExtra).toBe("2900");
    expect(stored?.martyrsWage).toBe("0");
    expect(payslipRowForEmployee("EMP-001")?.net).toBe("14900");
  });

  it("reads the employee payslip from the google live sheet row", () => {
    const periodKey = currentPeriodKey();
    const sheet = row({
      employeeId: "EMP-037",
      id: "EMP-037",
      payrollRowId: "grow_37",
      code: "EMP-037",
      name: "محمد مصطفى النجدي",
      baseSalary: "10000",
      net: "12187.48",
      computed: { baseSalary: "10000.52", net: "12187.48", name: "محمد مصطفى النجدي", jobTitle: "عامل" },
    });
    saveGooglePayrollRun({
      periodKey,
      status: "review",
      spreadsheetId: "sheet_test",
      syncVersion: 1,
      syncStatus: "SYNCED",
      rows: [sheet],
      sheetColumns: [
        { index: 3, letter: "D", key: "name", header: "الاسم", isYellow: false, system: false, identity: false },
        { index: 8, letter: "I", key: "baseSalary", header: "الراتب الأساسي للعامل (صافي)", isYellow: false, system: false, identity: false },
        { index: 30, letter: "AE", key: "net", header: "معامل حساب الاضافى", isYellow: false, system: false, identity: false },
      ],
    });
    publishGooglePayrollLive([sheet], periodKey);
    const slip = payslipRowForEmployee("EMP-037", periodKey);
    expect(slip?.baseSalary).toBe("10000.52");
    expect(slip?.net).toBe("12187.48");
    expect(slip?.jobTitle).toBe("عامل");
  });

  it("does not turn employee codes into negative numbers", () => {
    const periodKey = currentPeriodKey();
    applyGoogleRowsToMainPayroll(
      periodKey,
      [row({ employeeId: "EMP-642748", payrollRowId: "grow_muluiai7_crdoj8", code: "EMP-642748", name: "سالم محمد" })],
      { replace: true },
    );
    const payslip = payslipRowForEmployee("EMP-642748") as unknown as Record<string, string>;
    expect(payslip.code).toBe("EMP-642748");
    expect(payslip.employeeId).toBe("EMP-642748");
    expect(payslip.payrollRowId).toBe("grow_muluiai7_crdoj8");
  });

  it("builds a new google sheet roster from the employee file and merges period values by code", () => {
    const periodKey = currentPeriodKey();
    savePayroll(
      [
        {
          id: "payrow_old",
          name: "قديم زيادة",
          code: "099",
          baseSalary: "100",
          incentives: "0",
          deductions: "0",
          extraIncentive: "0",
          extraDeduction: "0",
          tax: "0",
          insurance: "0",
          net: "100",
        },
        {
          id: "payrow_012",
          name: "موظف 12",
          code: "012",
          baseSalary: "8800",
          incentives: "0",
          deductions: "0",
          extraIncentive: "0",
          extraDeduction: "0",
          tax: "0",
          insurance: "0",
          net: "8800",
        },
      ],
      periodKey,
    );
    saveEmployees([
      {
        id: "EMP-012",
        name: "موظف 12",
        department: "المبيعات",
        position: "بائع",
        phone: "010",
        salary: "2700",
        joinDate: "2026-01-01",
        status: "active",
        salaryCode: "012",
      },
      {
        id: "EMP-002",
        name: "موظف 2",
        department: "المخازن",
        position: "عامل",
        phone: "011",
        salary: "5000",
        joinDate: "2026-01-01",
        status: "active",
        salaryCode: "002",
      },
    ]);
    const built = buildGoogleRowsFromEmployees(periodKey, []);
    expect(built).toHaveLength(2);
    expect(built.some((row) => row.code === "099" || row.employeeId === "payrow_old")).toBe(false);
    const first = built.find((row) => row.employeeId === "EMP-012");
    expect(first?.code).toBe("EMP-012");
    expect(first?.baseSalary).toBe("8800");
    expect(first?.jobTitle).toBe("بائع");
    const second = built.find((row) => row.employeeId === "EMP-002");
    expect(second?.baseSalary).toBe("5000");
    applyGoogleRowsToMainPayroll(periodKey, built, { replace: true });
    const sheet = loadPayroll(periodKey).filter((row) => !row.isDemo);
    expect(sheet).toHaveLength(2);
    expect(sheet.some((row) => row.code === "099")).toBe(false);
    expect(sheet.find((row) => row.code === "EMP-012" || row.code === "012" || row.id === "EMP-012" || row.id === "payrow_012")?.baseSalary).toBe("8800");
  });

  it("does not restore a deleted code from google sync", () => {
    const periodKey = currentPeriodKey();
    saveEmployees(DEFAULT_EMPLOYEES.map((emp) => (emp.id === "EMP-001" ? { ...emp, salaryCode: "0001" } : emp)));
    savePayroll(
      [
        {
          id: "EMP-001",
          name: "أحمد محمد علي",
          code: "0001",
          baseSalary: "8000",
          incentives: "0",
          deductions: "0",
          extraIncentive: "0",
          extraDeduction: "0",
          tax: "0",
          insurance: "0",
          net: "8000",
        },
      ],
      periodKey,
    );
    markPayrollRowsRemoved(periodKey, ["EMP-001", "0001"]);
    expect(isPayrollIdentityRemoved(periodKey, "EMP-001", "0001")).toBe(true);
    applyGoogleRowsToMainPayroll(
      periodKey,
      [row({ employeeId: "EMP-001", payrollRowId: "grow_back", code: "0001", name: "أحمد محمد علي", baseSalary: "12000" })],
      { replace: true },
    );
    expect(loadPayroll(periodKey).some((item) => item.id === "EMP-001" || item.code === "0001")).toBe(false);
    expect(isPayrollIdentityRemoved(periodKey, "EMP-001")).toBe(true);
  });

  it("clears tombstones for codes present in an uploaded xlsx", async () => {
    saveEmployees(DEFAULT_EMPLOYEES.map((emp) => (emp.id === "EMP-001" ? { ...emp, salaryCode: "0001" } : emp)));
    const periodKey = currentPeriodKey();
    markPayrollRowsRemoved(periodKey, ["EMP-001", "0001"]);
    const buffer = googleFormatXlsx([
      ["EMP-001", "grow_keep", "0001", "أحمد محمد علي", "مندوب مبيعات", "17600", "300", "14900"],
    ]);
    const result = await importGooglePayrollXlsx(periodKey, buffer, "tester");
    expect(result.applied).toBe(true);
    expect(isPayrollIdentityRemoved(periodKey, "EMP-001", "0001")).toBe(false);
    expect(loadPayroll(periodKey).find((item) => item.id === "EMP-001")?.baseSalary).toBe("17600");
  });

  it("imports a paid google run xlsx into payroll 1 and the employee file", async () => {
    const periodKey = currentPeriodKey();
    saveEmployees([]);
    savePayroll([], periodKey);
    savePayrollRun({ periodKey, status: "paid", rows: [], audit: [] });
    saveGooglePayrollRun({
      periodKey,
      status: "paid",
      syncVersion: 1,
      syncStatus: "SYNCED",
      rows: [],
    });
    const buffer = googleFormatXlsx([
      ["EMP-088", "grow_088", "088", "موظف جديد 88", "بائع", "5000", "0", "5000"],
    ]);
    const result = await importGooglePayrollXlsx(periodKey, buffer, "tester");
    expect(result.applied).toBe(true);
    expect(loadGooglePayrollRun(periodKey)?.status).toBe("review");
    expect(loadPayrollRun(periodKey)?.status).toBe("review");
    expect(loadPayroll(periodKey).some((row) => row.code === "088" || row.id === "EMP-088")).toBe(true);
    expect(loadEmployees([]).some((emp) => emp.id === "EMP-088" || emp.salaryCode === "088")).toBe(true);
    expect((loadPayroll(periodKey).find((row) => row.code === "088" || row.id === "EMP-088")?.rowVersion || 0) > 0).toBe(true);
  });

  it("applies a newer google salary into payroll 1 and the employee file", () => {
    const periodKey = currentPeriodKey();
    saveEmployees([
      {
        id: "EMP-001",
        name: "أحمد محمد علي",
        department: "المبيعات",
        position: "مندوب مبيعات",
        phone: "010",
        salary: "8000",
        joinDate: "2026-01-01",
        status: "active",
        salaryCode: "0001",
      },
    ]);
    savePayroll(
      [
        {
          id: "EMP-001",
          name: "أحمد محمد علي",
          code: "0001",
          baseSalary: "8000",
          incentives: "0",
          deductions: "0",
          extraIncentive: "0",
          extraDeduction: "0",
          tax: "0",
          insurance: "0",
          net: "8000",
          rowVersion: 2,
          updatedAtMs: 1_000,
          source: "system",
        },
      ],
      periodKey,
    );
    applyGoogleRowsToMainPayroll(periodKey, [
      row({
        employeeId: "EMP-001",
        payrollRowId: "grow_live",
        code: "0001",
        name: "أحمد محمد علي",
        jobTitle: "مشرف مبيعات",
        baseSalary: "17600",
        source: "google_sheet",
      }),
    ]);
    expect(loadPayroll(periodKey).find((item) => item.id === "EMP-001")?.baseSalary).toBe("17600");
    const emp = loadEmployees([]).find((item) => item.id === "EMP-001");
    expect(emp?.salary).toBe("17600");
    expect(emp?.position).toBe("مشرف مبيعات");
  });

  it("does not treat a short google read as a wipe of the roster", () => {
    const last = [
      row({ employeeId: "EMP-001", payrollRowId: "a", code: "0001" }),
      row({ employeeId: "EMP-002", payrollRowId: "b", code: "0002" }),
      row({ employeeId: "EMP-003", payrollRowId: "c", code: "0003" }),
      row({ employeeId: "EMP-004", payrollRowId: "d", code: "0004" }),
    ];
    expect(confirmedGoogleDeletes(last, [], true)).toEqual([]);
    expect(confirmedGoogleDeletes(last, [last[0]], true)).toEqual([]);
    expect(confirmedGoogleDeletes(last, last.slice(0, 3), true)).toHaveLength(1);
  });

  it("rejects an older google row and keeps payroll 1", () => {
    const periodKey = currentPeriodKey();
    savePayroll(
      [
        {
          id: "EMP-001",
          name: "أحمد محمد علي",
          code: "0001",
          baseSalary: "15000",
          incentives: "0",
          deductions: "0",
          extraIncentive: "0",
          extraDeduction: "0",
          tax: "0",
          insurance: "0",
          net: "15000",
          rowVersion: 16,
          updatedAtMs: 2_000,
          source: "system",
        },
      ],
      periodKey,
    );
    applyGoogleRowsToMainPayroll(periodKey, [
      row({
        employeeId: "EMP-001",
        payrollRowId: "grow_old",
        code: "0001",
        name: "أحمد محمد علي",
        baseSalary: "12000",
        rowVersion: 15,
        updatedAtMs: 1_000,
        source: "google_sheet",
      }),
    ]);
    expect(loadPayroll(periodKey).find((item) => item.id === "EMP-001")?.baseSalary).toBe("15000");
  });

  it("keeps a system-only employee after a non-replace google pull of other rows", () => {
    const periodKey = currentPeriodKey();
    savePayroll(
      [
        {
          id: "EMP-088",
          name: "موظف جديد 88",
          code: "088",
          baseSalary: "5000",
          incentives: "0",
          deductions: "0",
          extraIncentive: "0",
          extraDeduction: "0",
          tax: "0",
          insurance: "0",
          net: "5000",
          rowVersion: 2,
          source: "system",
        },
      ],
      periodKey,
    );
    applyGoogleRowsToMainPayroll(periodKey, [
      row({ employeeId: "EMP-001", payrollRowId: "grow_1", code: "0001", name: "أحمد محمد علي", baseSalary: "8000" }),
    ]);
    const sheet = loadPayroll(periodKey).filter((item) => !item.isDemo);
    expect(sheet.some((item) => item.code === "088" || item.id === "EMP-088")).toBe(true);
    expect(sheet.some((item) => item.id === "EMP-001" || item.code === "0001")).toBe(true);
  });

  it("reapplies EMP-018 sheet salary onto the employee file even when the google hash is unchanged", () => {
    const periodKey = currentPeriodKey();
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
    const sheet = row({
      employeeId: "EMP-018",
      id: "EMP-018",
      payrollRowId: "grow_018",
      code: "EMP-018",
      name: "موظف 18",
      jobTitle: "محاسب أول",
      baseSalary: "9500",
      computed: { baseSalary: "9500" },
    });
    applyGoogleRowsToMainPayroll(periodKey, [sheet]);
    expect(loadEmployees([]).find((emp) => emp.id === "EMP-018")?.salary).toBe("9500");
    saveEmployees(loadEmployees([]).map((emp) => (emp.id === "EMP-018" ? { ...emp, salary: "8000" } : emp)));
    applyGoogleRowsToMainPayroll(periodKey, [sheet]);
    expect(loadEmployees([]).find((emp) => emp.id === "EMP-018")?.salary).toBe("9500");
    expect(loadEmployees([]).find((emp) => emp.id === "EMP-018")?.position).toBe("محاسب أول");
  });
});

describe("duplicate payroll sheet rows", () => {
  it("keeps the first row and flags later copies of the same employee", () => {
    const extra = extraDuplicateSheetRows([
      { sheetRow: 19, employeeId: "EMP-056", code: "EMP-056", name: "تمنا تجريبي" },
      { sheetRow: 20, employeeId: "EMP-056", code: "EMP-056", name: "تمنا تجريبي" },
      { sheetRow: 21, employeeId: "EMP-AH", code: "EMP-AH", name: "عبد الحميد تست" },
      { sheetRow: 22, employeeId: "EMP-AH", code: "EMP-AH", name: "عبد الحميد تست" },
      { sheetRow: 23, employeeId: "EMP-AH", code: "EMP-AH", name: "عبد الحميد تست" },
    ]);
    expect(extra.map((row) => row.sheetRow)).toEqual([20, 22, 23]);
  });

  it("collapses local payroll copies to one row per employee", () => {
    const rows = uniqueRowsByPayrollIdentity([
      { employeeId: "EMP-056", name: "تمنا تجريبي", sheetRow: 20, sheetLinked: true },
      { employeeId: "EMP-056", name: "تمنا تجريبي", sheetRow: 19, sheetLinked: true },
      { employeeId: "EMP-059", name: "عبد الحميد تست", sheetRow: 23 },
      { employeeId: "EMP-059", name: "عبد الحميد تست", sheetRow: 21, sheetLinked: true },
      { employeeId: "EMP-059", name: "عبد الحميد تست", sheetRow: 22 },
    ]);
    expect(rows).toEqual([
      { employeeId: "EMP-056", name: "تمنا تجريبي", sheetRow: 19, sheetLinked: true },
      { employeeId: "EMP-059", name: "عبد الحميد تست", sheetRow: 21, sheetLinked: true },
    ]);
  });
});
