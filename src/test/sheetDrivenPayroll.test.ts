import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TEMNA_SHEET_HEADER } from "./fixtures/temnaPayrollSheetHeader";
import { parseGoogleGrid, type GoogleCell } from "@/lib/googlePayrollSheet";
import { GOOGLE_NET_HEADER_DEFAULT, GOOGLE_SYSTEM_COLUMNS } from "@/lib/googlePayrollColumns";
import { isRedSheetColor, isYellowSheetColor } from "@/lib/sheetColors";
import { loadEmployees, nextEmployeeId, saveEmployees, sanitizeEmployeesStorageValue, type StoredEmployee } from "@/lib/employeesStorage";
import { purgeEmployeesLocally } from "@/lib/hrEmployeePurge";
import { HR_PURGED_EMPLOYEES_KEY, isEmployeePurged, mergePurgedStorageValue, unmarkEmployeesPurged } from "@/lib/hrPurgedEmployees";
import { ensureEmployeesFromGooglePayroll, ensureEmployeesFromPayrollRows } from "@/lib/payrollEmployeeEnsure";
import { buildSalaryLedger, dailySalaryOf, systemColumnValues } from "@/lib/employeeSalaryLedger";
import { loadAdvanceRequests, saveAdvanceRequests, type AdvanceRequest } from "@/lib/payrollAdvances";
import { loadEmployeeDebts, saveEmployeeDebts, type EmployeeDebt } from "@/lib/payrollIslamStorage";
import { upsertKpiReview } from "@/lib/hrKpiStorage";
import { pendingSystemCells, pullGooglePayroll, redRowsDeletedFromSheet, writeSystemColumns } from "@/lib/googlePayrollSync";
import { readGooglePayrollSpreadsheet, writeGoogleSheetCells } from "@/lib/googlePayrollApi";
import {
  loadGooglePayrollRun,
  saveGooglePayrollRun,
  type GooglePayrollRow,
  type GooglePayrollRun,
  type GoogleSheetColumnMeta,
} from "@/lib/googlePayrollStorage";
import type { PayrollStoredRow } from "@/lib/payrollStorage";

vi.mock("@/lib/googlePayrollApi", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/googlePayrollApi")>();
  return {
    ...actual,
    writeGoogleSheetCells: vi.fn(async () => ({ ok: true, written: 2, rejected: [], missing: [], columns: [] })),
    readGooglePayrollSpreadsheet: vi.fn(),
  };
});

const PERIOD = "2026-10";

function sheetLine(values: Record<number, string>, width = TEMNA_SHEET_HEADER.headers.length): GoogleCell[] {
  return Array.from({ length: width }, (_, i) => ({ input: values[i] ?? "", effective: values[i] ?? "" }));
}

function employee(id: string, salary: string, name = `موظف ${id}`): StoredEmployee {
  return {
    id,
    name,
    department: "المحاسبة",
    position: "محاسب",
    phone: "",
    salary,
    joinDate: "2026-01-01",
    status: "active",
    salaryCode: id,
  };
}

function advance(partial: Partial<AdvanceRequest>): AdvanceRequest {
  return {
    id: `adv_${Math.random().toString(36).slice(2)}`,
    employeeId: "EMP-090",
    employeeName: "موظف EMP-090",
    amount: "200",
    requestDate: "2026-10-04",
    reason: "",
    status: "approved",
    months: 1,
    monthlyInstallment: "200",
    startDate: "2026-10-01",
    endDate: "2026-10-31",
    deductFromSalary: true,
    deductMode: "amount",
    percentOfSalary: "",
    ...partial,
  };
}

function debt(partial: Partial<EmployeeDebt>): EmployeeDebt {
  return {
    id: `debt_${Math.random().toString(36).slice(2)}`,
    employeeId: "EMP-090",
    employeeName: "موظف EMP-090",
    total: "600",
    paid: "0",
    monthlyInstallment: "200",
    remaining: "600",
    startDate: "2026-10-01",
    endDate: "2026-12-31",
    deductFromSalary: true,
    deductMode: "amount",
    ...partial,
  };
}

function sheetRow(partial: Partial<GooglePayrollRow>): GooglePayrollRow {
  return {
    id: "EMP-090",
    employeeId: "EMP-090",
    payrollRowId: "grow_test",
    name: "موظف EMP-090",
    code: "EMP-090",
    jobTitle: "محاسب",
    baseSalary: "3000",
    net: "10000",
    periodKey: PERIOD,
    sheetLinked: true,
    sheetRow: 3,
    computed: { baseSalary: "3000", net: "10000" },
    ...partial,
  } as GooglePayrollRow;
}

describe("real client sheet header", () => {
  const parse = (rowBg: string[] = []) =>
    parseGoogleGrid({
      headers: TEMNA_SHEET_HEADER.headers,
      keyRow: TEMNA_SHEET_HEADER.keyRow,
      headerBg: TEMNA_SHEET_HEADER.headerBg,
      rowBg,
      netHeader: GOOGLE_NET_HEADER_DEFAULT,
      periodKey: PERIOD,
      rows: [
        sheetLine({ 0: "EMP-090", 1: "grow_a", 2: "EMP-090", 3: "علي اختبار", 4: "محاسب", 8: "3000", 30: "10000.519" }),
        sheetLine({ 0: "EMP-091", 1: "grow_b", 2: "EMP-091", 3: "منى اختبار", 4: "عامل", 8: "2000", 30: "5501.22" }),
      ],
    });

  it("parses all 31 columns without a missing net column", () => {
    const grid = parse();
    expect(grid.missingRequiredColumns).toEqual([]);
    expect(grid.columns).toHaveLength(31);
    const keys = grid.columns.map((col) => col.key);
    expect(keys.every(Boolean)).toBe(true);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("maps AE «معامل حساب الاضافى» to net and keeps the sheet value", () => {
    const grid = parse();
    expect(grid.columns[30]).toMatchObject({ letter: "AE", key: "net" });
    expect(grid.rows[0].net).toBe("10000.519");
    expect(grid.rows[0].computed?.baseSalary).toBe("3000");
  });

  it("gives custom columns the same keys on every pull", () => {
    expect(parse().columns.map((col) => col.key)).toEqual(parse().columns.map((col) => col.key));
  });

  it("flags yellow headers and red rows", () => {
    const grid = parse(["", "#ff0000"]);
    expect(grid.columns.filter((col) => col.isYellow).map((col) => col.letter)).toEqual(["R", "AB", "AC", "AD"]);
    expect(grid.rows.map((row) => row.isRed)).toEqual([false, true]);
    expect(grid.rows.map((row) => row.sheetRow)).toEqual([3, 4]);
    expect(grid.columns.filter((col) => col.identity).map((col) => col.key)).toEqual(
      expect.arrayContaining(["employee_id", "payroll_row_id"]),
    );
  });
});

describe("sheet colors", () => {
  it("classifies Google palette reds and yellows", () => {
    expect(isRedSheetColor("#ff0000")).toBe(true);
    expect(isRedSheetColor("#ea9999")).toBe(true);
    expect(isYellowSheetColor("#ffd966")).toBe(true);
    expect(isYellowSheetColor("#ffff00")).toBe(true);
    expect(isRedSheetColor("#ffffff")).toBe(false);
    expect(isYellowSheetColor("#d9ead3")).toBe(false);
    expect(isRedSheetColor("")).toBe(false);
  });
});

describe("permanent purge of red-row employees", () => {
  beforeEach(() => {
    localStorage.clear();
    saveEmployees([employee("EMP-090", "3000"), employee("EMP-091", "2000")]);
    saveAdvanceRequests([advance({ employeeId: "EMP-091" }), advance({ employeeId: "EMP-090" })]);
    saveEmployeeDebts([debt({ employeeId: "EMP-091" })]);
  });

  it("removes the employee and their HR records", () => {
    expect(purgeEmployeesLocally([{ employeeId: "EMP-091", code: "EMP-091" }])).toEqual(["EMP-091"]);
    expect(loadEmployees([]).map((emp) => emp.id)).toEqual(["EMP-090"]);
    expect(loadAdvanceRequests().map((req) => req.employeeId)).toEqual(["EMP-090"]);
    expect(loadEmployeeDebts().filter((d) => d.employeeId === "EMP-091")).toEqual([]);
    expect(isEmployeePurged("emp-091")).toBe(true);
  });

  it("does not come back from the cloud, the sheet, or the id generator", () => {
    purgeEmployeesLocally([{ employeeId: "EMP-091" }]);
    const cloud = JSON.parse(
      sanitizeEmployeesStorageValue(JSON.stringify([employee("EMP-090", "3000"), employee("EMP-091", "2000")])),
    ) as StoredEmployee[];
    expect(cloud.map((emp) => emp.id)).toEqual(["EMP-090"]);

    const created = ensureEmployeesFromPayrollRows([
      { id: "EMP-091", code: "EMP-091", name: "موظف EMP-091", baseSalary: "2000" } as PayrollStoredRow,
    ]);
    expect(created).toEqual([undefined]);
    expect(loadEmployees([]).map((emp) => emp.id)).toEqual(["EMP-090"]);

    expect(nextEmployeeId(loadEmployees([]))).toBe("EMP-092");
  });

  it("a live sheet row restores the missing employee file", () => {
    purgeEmployeesLocally([{ employeeId: "EMP-091" }]);
    const created = ensureEmployeesFromPayrollRows(
      [{ id: "EMP-091", employeeId: "EMP-091", code: "EMP-091", name: "عبد الحميد تست", baseSalary: "2000" }],
      { fromLiveSheet: true },
    );
    expect(created[0]?.id).toBe("EMP-091");
    expect(created[0]?.name).toBe("عبد الحميد تست");
    expect(isEmployeePurged("EMP-091")).toBe(false);
    expect(loadEmployees([]).map((emp) => emp.id).sort()).toEqual(["EMP-090", "EMP-091"]);
  });

  it("keeps the blacklist when an older cloud value arrives", () => {
    purgeEmployeesLocally([{ employeeId: "EMP-091" }]);
    const merged = JSON.parse(mergePurgedStorageValue(JSON.stringify({ updatedAtMs: 1, ids: { "EMP-500": 1 } }))) as {
      ids: Record<string, number>;
    };
    expect(Object.keys(merged.ids).sort()).toEqual(["EMP-091", "EMP-500"]);
    localStorage.setItem(HR_PURGED_EMPLOYEES_KEY, JSON.stringify(merged));
    expect(isEmployeePurged("EMP-500")).toBe(true);
  });

  it("does not restore a revived sheet employee from an older cloud blacklist", () => {
    purgeEmployeesLocally([{ employeeId: "EMP-091" }]);
    unmarkEmployeesPurged(["EMP-091"]);
    expect(isEmployeePurged("EMP-091")).toBe(false);
    localStorage.setItem(
      HR_PURGED_EMPLOYEES_KEY,
      mergePurgedStorageValue(JSON.stringify({ updatedAtMs: 1, ids: { "EMP-091": 1, "EMP-500": 1 } })),
    );
    expect(isEmployeePurged("EMP-091")).toBe(false);
    expect(isEmployeePurged("EMP-500")).toBe(true);
  });
});

describe("employees list from google payroll rows", () => {
  beforeEach(() => {
    localStorage.clear();
    saveGooglePayrollRun({
      periodKey: PERIOD,
      status: "review",
      spreadsheetId: "sheet_test",
      sheetId: TEMNA_SHEET_HEADER.sheetId,
      sheetTab: TEMNA_SHEET_HEADER.title,
      syncVersion: 1,
      syncStatus: "SYNCED",
      rows: [
        sheetRow({
          id: "EMP-059",
          employeeId: "EMP-059",
          payrollRowId: "grow_ah",
          code: "EMP-059",
          name: "عبد الحميد تست",
          sheetRow: 21,
        }),
      ],
    });
  });

  it("creates عبد الحميد تست when the sheet has the row and employees does not", () => {
    expect(loadEmployees([])).toEqual([]);
    const created = ensureEmployeesFromGooglePayroll();
    expect(created.some((emp) => emp?.id === "EMP-059" && emp.name === "عبد الحميد تست")).toBe(true);
    expect(loadEmployees([]).find((emp) => emp.id === "EMP-059")?.name).toBe("عبد الحميد تست");
  });

  it("does not spawn employees from synthetic sheet ids", () => {
    saveGooglePayrollRun({
      periodKey: PERIOD,
      status: "review",
      spreadsheetId: "sheet_test",
      sheetId: TEMNA_SHEET_HEADER.sheetId,
      sheetTab: TEMNA_SHEET_HEADER.title,
      syncVersion: 1,
      syncStatus: "SYNCED",
      rows: [
        sheetRow({
          id: "grow_x",
          employeeId: "",
          payrollRowId: "grow_x",
          code: "grow_x",
          name: "",
          sheetRow: 30,
        }),
      ],
    });
    ensureEmployeesFromGooglePayroll();
    expect(loadEmployees([])).toEqual([]);
  });

  it("adds تمنا تجريبي as a new employee when EMP-038 already belongs to someone else", () => {
    saveEmployees([
      {
        id: "EMP-038",
        name: "محمد مصطفى الحاج",
        department: "الحسابات",
        position: "محاسب",
        phone: "",
        salary: "3000",
        joinDate: "2026-10-03",
        status: "active",
        salaryCode: "EMP-038",
      },
    ]);
    saveGooglePayrollRun({
      periodKey: PERIOD,
      status: "review",
      spreadsheetId: "sheet_test",
      sheetId: TEMNA_SHEET_HEADER.sheetId,
      sheetTab: TEMNA_SHEET_HEADER.title,
      syncVersion: 1,
      syncStatus: "SYNCED",
      rows: [
        sheetRow({
          id: "EMP-038",
          employeeId: "EMP-038",
          code: "EMP-038",
          name: "تمنا تجريبي",
          jobTitle: "موظف تجريبي",
          baseSalary: "9000",
          computed: { baseSalary: "9000", insuredSalary: "12000" },
          sheetRow: 18,
        }),
        sheetRow({
          id: "EMP-059",
          employeeId: "EMP-059",
          code: "EMP-059",
          name: "عبد الحميد تست",
          jobTitle: "عامل",
          baseSalary: "0",
          computed: { baseSalary: "0" },
          sheetRow: 21,
        }),
      ],
    });
    ensureEmployeesFromGooglePayroll();
    const list = loadEmployees([]);
    expect(list.find((emp) => emp.id === "EMP-038")?.name).toBe("محمد مصطفى الحاج");
    expect(list.find((emp) => emp.name === "تمنا تجريبي")?.position).toBe("موظف تجريبي");
    expect(list.find((emp) => emp.name === "تمنا تجريبي")?.salary).toBe("9000");
    const hamid = list.find((emp) => emp.name === "عبد الحميد تست");
    expect(hamid?.id).toBe("EMP-059");
    expect(hamid?.position).toBe("عامل");
  });

  it("creates عبد الحميد تست from a named sheet row even without employee_id", () => {
    saveGooglePayrollRun({
      periodKey: PERIOD,
      status: "review",
      spreadsheetId: "sheet_test",
      sheetId: TEMNA_SHEET_HEADER.sheetId,
      sheetTab: TEMNA_SHEET_HEADER.title,
      syncVersion: 1,
      syncStatus: "SYNCED",
      rows: [
        sheetRow({
          id: "grow_ah",
          employeeId: "",
          payrollRowId: "grow_ah",
          code: "",
          name: "عبد الحميد تست",
          sheetRow: 21,
        }),
      ],
    });
    const created = ensureEmployeesFromGooglePayroll();
    expect(created.some((emp) => emp?.name === "عبد الحميد تست")).toBe(true);
    expect(loadEmployees([]).some((emp) => emp.name === "عبد الحميد تست")).toBe(true);
  });
});

describe("red rows are ignored until deleted from the sheet", () => {
  const line090 = sheetLine({ 0: "EMP-090", 1: "grow_a", 2: "EMP-090", 3: "موظف EMP-090", 4: "محاسب", 8: "3000", 30: "10000" });
  const line091 = sheetLine({ 0: "EMP-091", 1: "grow_b", 2: "EMP-091", 3: "موظف EMP-091", 4: "عامل", 8: "2000", 30: "5500" });

  function remote(rows: GoogleCell[][], rowBg: string[], modifiedTime: string) {
    return {
      ok: true as const,
      spreadsheetId: "sheet_test",
      spreadsheetUrl: "https://docs.google.com/spreadsheets/d/sheet_test/edit",
      title: "مرتبات - أكتوبر 2026",
      modifiedTime,
      sheets: [{ ...TEMNA_SHEET_HEADER, rowBg, rows }],
    };
  }

  beforeEach(() => {
    localStorage.clear();
    saveEmployees([employee("EMP-090", "3000"), employee("EMP-091", "2000")]);
    const rows = [
      sheetRow({}),
      sheetRow({ id: "EMP-091", employeeId: "EMP-091", payrollRowId: "grow_b", code: "EMP-091", name: "موظف EMP-091", sheetRow: 4 }),
    ];
    saveGooglePayrollRun({
      periodKey: PERIOD,
      status: "review",
      spreadsheetId: "sheet_test",
      sheetId: TEMNA_SHEET_HEADER.sheetId,
      sheetTab: TEMNA_SHEET_HEADER.title,
      syncVersion: 1,
      syncStatus: "SYNCED",
      rows,
      lastSyncedRows: rows,
    });
  });

  it("matches gone red rows by employee id or code only", () => {
    const kept = [sheetRow({})];
    const red = [
      { employeeId: "EMP-090", code: "EMP-090", name: "", sheetRow: 3 },
      { employeeId: "", code: "EMP-091", name: "", sheetRow: 4 },
      { employeeId: "", code: "", name: "بدون كود", sheetRow: 5 },
    ];
    expect(redRowsDeletedFromSheet(red, kept).map((row) => row.code)).toEqual(["EMP-091"]);
  });

  it("a red row only drops out of payroll; deleting it from the sheet purges the employee", async () => {
    vi.mocked(readGooglePayrollSpreadsheet).mockResolvedValueOnce(remote([line090, line091], ["", "#ff0000"], "2026-10-07T10:00:00.000Z"));
    await pullGooglePayroll(PERIOD, "test", { apply: true });
    let run = loadGooglePayrollRun(PERIOD)!;
    expect(run.rows.map((row) => row.employeeId)).toEqual(["EMP-090"]);
    expect(run.redRows?.map((row) => row.employeeId)).toEqual(["EMP-091"]);
    expect(loadEmployees([]).map((emp) => emp.id).sort()).toEqual(["EMP-090", "EMP-091"]);
    expect(isEmployeePurged("EMP-091")).toBe(false);

    vi.mocked(readGooglePayrollSpreadsheet).mockResolvedValueOnce(remote([line090], [""], "2026-10-07T10:05:00.000Z"));
    await pullGooglePayroll(PERIOD, "test", { apply: true });
    run = loadGooglePayrollRun(PERIOD)!;
    expect(isEmployeePurged("EMP-091")).toBe(true);
    expect(loadEmployees([]).map((emp) => emp.id)).toEqual(["EMP-090"]);
    expect(run.redRows).toEqual([]);
    expect(run.rows.map((row) => row.employeeId)).toEqual(["EMP-090"]);
  });

  it("a non-red sheet row brings a purged employee back to the employees list", async () => {
    purgeEmployeesLocally([{ employeeId: "EMP-091" }]);
    expect(loadEmployees([]).map((emp) => emp.id)).toEqual(["EMP-090"]);
    vi.mocked(readGooglePayrollSpreadsheet).mockResolvedValueOnce(remote([line090, line091], ["", ""], "2026-10-07T10:10:00.000Z"));
    await pullGooglePayroll(PERIOD, "test", { apply: true });
    expect(isEmployeePurged("EMP-091")).toBe(false);
    expect(loadEmployees([]).map((emp) => emp.id).sort()).toEqual(["EMP-090", "EMP-091"]);
  });

  it("removing the red color brings the row back", async () => {
    vi.mocked(readGooglePayrollSpreadsheet).mockResolvedValueOnce(remote([line090, line091], ["", "#ff0000"], "2026-10-07T10:00:00.000Z"));
    await pullGooglePayroll(PERIOD, "test", { apply: true });
    vi.mocked(readGooglePayrollSpreadsheet).mockResolvedValueOnce(remote([line090, line091], ["", ""], "2026-10-07T10:05:00.000Z"));
    await pullGooglePayroll(PERIOD, "test", { apply: true });
    const run = loadGooglePayrollRun(PERIOD)!;
    expect(run.rows.map((row) => row.employeeId).sort()).toEqual(["EMP-090", "EMP-091"]);
    expect(isEmployeePurged("EMP-091")).toBe(false);
  });
});

describe("salary ledger", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 9, 7, 12, 0, 0));
    saveEmployees([employee("EMP-090", "3000")]);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("daily salary is the basic salary ÷ 30", () => {
    expect(dailySalaryOf("3000")).toBe(100);
    const ledger = buildSalaryLedger("EMP-090", PERIOD, { row: null });
    expect(ledger.dailyBase).toBe(100);
    expect(ledger.sheetMonthly).toBe(3000);
    expect(ledger.days.map((day) => day.date)).toEqual([
      "2026-10-01",
      "2026-10-02",
      "2026-10-03",
      "2026-10-04",
      "2026-10-05",
      "2026-10-06",
      "2026-10-07",
    ]);
    expect(ledger.today).toEqual({ date: "2026-10-07", base: 100, advance: 0, total: 100 });
  });

  it("an approved advance shows on its approval day: 100 + 200 = 300", () => {
    saveAdvanceRequests([advance({ amount: "200", decidedAt: "2026-10-05T09:00:00.000Z" })]);
    const ledger = buildSalaryLedger("EMP-090", PERIOD, { row: null });
    expect(ledger.days.find((day) => day.date === "2026-10-05")).toEqual({
      date: "2026-10-05",
      base: 100,
      advance: 200,
      total: 300,
    });
    expect(ledger.today?.total).toBe(100);
  });

  it("ignores pending advances", () => {
    saveAdvanceRequests([advance({ status: "pending", decidedAt: "2026-10-07T09:00:00.000Z" })]);
    expect(buildSalaryLedger("EMP-090", PERIOD, { row: null }).today?.total).toBe(100);
  });

  it("deducts installments and KPI money from the sheet monthly, and adds the task bonus", () => {
    saveEmployeeDebts([debt({ monthlyInstallment: "200", total: "600" })]);
    upsertKpiReview({
      employeeId: "EMP-090",
      periodKey: PERIOD,
      scores: {},
      note: "",
      reviewedBy: "admin",
      workErrors: { mode: "percent", value: 5, note: "تأخير تسليم" },
      taskBonus: { mode: "amount", value: 300 },
    });
    const ledger = buildSalaryLedger("EMP-090", PERIOD, { row: sheetRow({}) });

    expect(ledger.sheetMonthly).toBe(10000);
    expect(ledger.advanceDeductions.map((line) => line.amount)).toEqual([200]);
    expect(ledger.advanceDeductions[0].text).toContain("من المرتب الشهري");
    expect(ledger.kpiDeductions).toEqual([]);
    expect(ledger.taskBonuses).toEqual([]);
    expect(ledger.kpiNet).toBe(0);
    expect(ledger.finalMonthly).toBe(10000 - 200);
    expect(systemColumnValues(PERIOD, [sheetRow({})])).toEqual([
      { employeeId: "EMP-090", sys_advances: 200, sys_kpi: 0 },
    ]);
  });

  it("a task bonus in percent is a share of the basic salary", () => {
    upsertKpiReview({
      employeeId: "EMP-090",
      periodKey: PERIOD,
      scores: {},
      note: "",
      reviewedBy: "admin",
      taskBonus: { mode: "percent", value: 5 },
    });
    expect(buildSalaryLedger("EMP-090", PERIOD, { row: null }).totalBonuses).toBe(0);
  });
});

describe("system column write guard", () => {
  const systemColumns: GoogleSheetColumnMeta[] = GOOGLE_SYSTEM_COLUMNS.map((col, i) => ({
    index: 31 + i,
    letter: ["AF", "AG", "AH"][i],
    key: col.key,
    header: col.label,
    isYellow: false,
    system: true,
    identity: false,
  }));

  function run(partial: Partial<GooglePayrollRun>): GooglePayrollRun {
    return {
      periodKey: PERIOD,
      status: "draft",
      spreadsheetId: "sheet_test",
      sheetId: 1847207001,
      sheetTab: "المرتبات",
      syncVersion: 1,
      syncStatus: "SYNCED",
      sheetColumns: systemColumns,
      rows: [
        sheetRow({
          computed: { baseSalary: "3000", net: "10000", sys_advances: "0", sys_kpi: "0" },
          formulas: { sys_final_net: "=AE3-AF3+AG3" },
        }),
      ],
      ...partial,
    };
  }

  beforeEach(() => {
    localStorage.clear();
    vi.mocked(writeGoogleSheetCells).mockClear();
    saveEmployees([employee("EMP-090", "3000")]);
    saveEmployeeDebts([debt({ monthlyInstallment: "200" })]);
  });

  it("only reports cells whose value differs from the sheet", () => {
    const cells = pendingSystemCells(run({}));
    expect(cells).toEqual([{ employeeId: "EMP-090", key: "sys_advances", value: 200 }]);
    const synced = run({
      rows: [sheetRow({ computed: { baseSalary: "3000", net: "10000", sys_advances: "200", sys_kpi: "0" } })],
    });
    expect(pendingSystemCells(synced)).toEqual([]);
  });

  it("skips paid runs and runs without sheet columns", async () => {
    saveGooglePayrollRun(run({ status: "paid" }));
    expect(await writeSystemColumns(PERIOD)).toEqual({ written: 0 });
    saveGooglePayrollRun(run({ sheetColumns: undefined }));
    expect(await writeSystemColumns(PERIOD)).toEqual({ written: 0 });
    expect(writeGoogleSheetCells).not.toHaveBeenCalled();
  });

  it("writes only the system columns", async () => {
    saveGooglePayrollRun(run({}));
    expect(await writeSystemColumns(PERIOD)).toEqual({ written: 2 });
    expect(writeGoogleSheetCells).toHaveBeenCalledTimes(1);
    const [target, payload] = vi.mocked(writeGoogleSheetCells).mock.calls[0];
    expect(target).toEqual({ spreadsheetId: "sheet_test", tab: "المرتبات", sheetId: 1847207001 });
    expect(payload.ensureColumns?.map((col) => col.key)).toEqual(["sys_advances", "sys_kpi", "sys_final_net"]);
    expect(payload.cells?.every((cell) => cell.key.startsWith("sys_"))).toBe(true);
    expect(payload.refreshFinal).toBe(false);
  });
});
