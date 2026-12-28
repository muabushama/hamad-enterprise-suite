import { beforeEach, describe, expect, it, vi } from "vitest";
import { googlePayrollColumns } from "@/lib/googlePayrollColumns";

const mocks = vi.hoisted(() => ({
  meta: vi.fn(),
  read: vi.fn(),
  write: vi.fn(),
}));

vi.mock("@/lib/googlePayrollApi", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/googlePayrollApi")>();
  return {
    ...actual,
    googleSheetModifiedTime: (...args: unknown[]) => mocks.meta(...args),
    readGooglePayrollSpreadsheet: (...args: unknown[]) => mocks.read(...args),
    writeGooglePayrollSpreadsheet: (...args: unknown[]) => mocks.write(...args),
  };
});

const { syncGooglePayrollPeriod, triggerGooglePayrollSync, withoutRemovedPayrollRows, clearGoogleLiveAuthPause, googleLiveAuthPaused } = await import("@/lib/googlePayrollSync");
const { loadGooglePayrollLive, loadGooglePayrollRun, saveGooglePayrollRun, seedGooglePayrollRows } = await import(
  "@/lib/googlePayrollStorage"
);
const { loadPayroll, loadPayrollSheetRemoved } = await import("@/lib/payrollStorage");

const PERIOD = "2026-09";
const OLD_TIME = "2026-09-01T10:00:00.000Z";
const NEW_TIME = "2026-09-01T10:05:00.000Z";

function gridRow(values: Record<string, string>): string[] {
  return googlePayrollColumns().map((col) => values[col.key] ?? "");
}

function sheetPayload(rows: string[][], modifiedTime: string) {
  const columns = googlePayrollColumns();
  return {
    ok: true as const,
    spreadsheetId: "SS1",
    spreadsheetUrl: "https://docs.google.com/spreadsheets/d/SS1/edit",
    title: "مرتبات - سبتمبر 2026",
    modifiedTime,
    sheets: [
      {
        title: "المرتبات",
        headers: columns.map((col) => col.label),
        keyRow: columns.map((col) => col.key),
        rows: rows.map((line) => line.map((value) => ({ input: value, effective: value }))),
      },
    ],
  };
}

function seedLinkedRun() {
  saveGooglePayrollRun({
    periodKey: PERIOD,
    status: "review",
    spreadsheetId: "SS1",
    syncVersion: 1,
    syncStatus: "SYNCED",
    lastSyncedHash: "hash-before",
    lastGoogleUpdate: OLD_TIME,
    rows: [],
  });
}

describe("google payroll live sync", () => {
  beforeEach(() => {
    localStorage.clear();
    clearGoogleLiveAuthPause();
    mocks.meta.mockReset();
    mocks.read.mockReset();
    mocks.write.mockReset();
    mocks.write.mockResolvedValue({ ok: true });
    seedLinkedRun();
  });

  it("skips the full sheet read while google modifiedTime did not change", async () => {
    mocks.meta.mockResolvedValue({ ok: true, spreadsheetId: "SS1", modifiedTime: OLD_TIME });
    await syncGooglePayrollPeriod(PERIOD, "tester");
    expect(mocks.meta).toHaveBeenCalledTimes(1);
    expect(mocks.read).not.toHaveBeenCalled();
  });

  it("pulls and applies the sheet once google modifiedTime moves", async () => {
    mocks.meta.mockResolvedValue({ ok: true, spreadsheetId: "SS1", modifiedTime: NEW_TIME });
    mocks.read.mockResolvedValue(
      sheetPayload(
        [
          gridRow({
            employee_id: "EMP-001",
            payroll_row_id: "grow_live",
            code: "0001",
            name: "أحمد محمد علي",
            baseSalary: "17600",
            net: "14900",
          }),
        ],
        NEW_TIME,
      ),
    );
    await syncGooglePayrollPeriod(PERIOD, "tester");
    expect(mocks.read).toHaveBeenCalledTimes(1);
    const run = loadGooglePayrollRun(PERIOD);
    expect(run?.rows.find((row) => row.employeeId === "EMP-001")?.baseSalary).toBe("17600");
    expect(run?.lastGoogleUpdate).toBe(NEW_TIME);
    expect(loadPayroll(PERIOD).find((row) => row.id === "EMP-001")?.baseSalary).toBe("17600");
  });

  it("reads only the payroll tab", async () => {
    const time = "2026-09-01T10:09:00.000Z";
    mocks.meta.mockResolvedValue({ ok: true, spreadsheetId: "SS1", modifiedTime: time });
    mocks.read.mockResolvedValue(sheetPayload([gridRow({ employee_id: "EMP-001", code: "0001", name: "أحمد" })], time));
    await syncGooglePayrollPeriod(PERIOD, "tester");
    expect(mocks.read).toHaveBeenCalledWith("SS1", "المرتبات");
  });

  it("pauses live polling when the google token is revoked", async () => {
    mocks.meta.mockResolvedValue({ ok: false, error: "Token has been expired or revoked" });
    await syncGooglePayrollPeriod(PERIOD, "tester");
    expect(mocks.read).not.toHaveBeenCalled();
    expect(googleLiveAuthPaused()).toBe(true);
    expect(loadGooglePayrollRun(PERIOD)?.syncError).toMatch(/expired|revoked|ملغي/i);
    mocks.meta.mockClear();
    await syncGooglePayrollPeriod(PERIOD, "tester");
    expect(mocks.meta).not.toHaveBeenCalled();
  });

  it("stores the failure on the run instead of swallowing it", async () => {
    mocks.meta.mockResolvedValue({ ok: false, error: "unknown action" });
    mocks.read.mockResolvedValue({ ok: false, error: "حساب Google غير مربوط" });
    await syncGooglePayrollPeriod(PERIOD, "tester");
    const run = loadGooglePayrollRun(PERIOD);
    expect(run?.syncStatus).toBe("FAILED");
    expect(run?.syncError).toBe("حساب Google غير مربوط");
  });

  it("falls back to the full read when the cheap modifiedTime check is unavailable", async () => {
    mocks.meta.mockResolvedValue({ ok: false, error: "unknown action" });
    mocks.read.mockResolvedValue(
      sheetPayload(
        [gridRow({ employee_id: "EMP-001", code: "0001", name: "أحمد محمد علي", baseSalary: "9100", net: "9100" })],
        "2026-09-01T10:12:00.000Z",
      ),
    );
    await syncGooglePayrollPeriod(PERIOD, "tester");
    expect(mocks.read).toHaveBeenCalledTimes(1);
    expect(loadGooglePayrollRun(PERIOD)?.rows.find((row) => row.employeeId === "EMP-001")?.baseSalary).toBe("9100");
  });

  it("keeps a row deleted from the sheet out of payroll 1 and out of the next push", async () => {
    const stay = { employee_id: "EMP-001", payroll_row_id: "grow_a", code: "0001", name: "أحمد", baseSalary: "500" };
    const gone = { employee_id: "EMP-002", payroll_row_id: "grow_b", code: "0002", name: "سالم", baseSalary: "700" };
    mocks.meta.mockResolvedValue({ ok: true, spreadsheetId: "SS1", modifiedTime: NEW_TIME });
    mocks.read.mockResolvedValue(sheetPayload([gridRow(stay), gridRow(gone)], NEW_TIME));
    await syncGooglePayrollPeriod(PERIOD, "tester");
    expect(loadPayroll(PERIOD).some((row) => row.id === "EMP-002")).toBe(true);

    // نفس الشيت بعد مسح سطر سالم
    const laterTime = "2026-09-01T10:09:00.000Z";
    mocks.meta.mockResolvedValue({ ok: true, spreadsheetId: "SS1", modifiedTime: laterTime });
    mocks.read.mockResolvedValue(sheetPayload([gridRow(stay)], laterTime));
    await syncGooglePayrollPeriod(PERIOD, "tester");

    expect(loadPayroll(PERIOD).some((row) => row.id === "EMP-002")).toBe(false);
    expect(loadPayrollSheetRemoved(PERIOD)).toContain("EMP-002");
    expect(loadGooglePayrollRun(PERIOD)?.rows.some((row) => row.employeeId === "EMP-002")).toBe(false);
    expect(loadGooglePayrollLive("EMP-002", PERIOD)).toBeUndefined();

    // إعادة البناء من ملف الموظفين ما ترجّعهوش
    expect(seedGooglePayrollRows(PERIOD).some((row) => row.employeeId === "EMP-002")).toBe(false);
    // والدفع بعد كده ما يكتبهوش تاني في Google
    expect(withoutRemovedPayrollRows(PERIOD, [{ employeeId: "EMP-002", payrollRowId: "grow_b" } as never])).toHaveLength(0);
  });

  it("never restores a deleted row when google leftover cells still contain it", async () => {
    const stay = { employee_id: "EMP-001", payroll_row_id: "grow_a", code: "0001", name: "أحمد", baseSalary: "500" };
    const gone = { employee_id: "EMP-002", payroll_row_id: "grow_b", code: "0002", name: "سالم", baseSalary: "700" };
    mocks.meta.mockResolvedValue({ ok: true, spreadsheetId: "SS1", modifiedTime: NEW_TIME });
    mocks.read.mockResolvedValue(sheetPayload([gridRow(stay), gridRow(gone)], NEW_TIME));
    await syncGooglePayrollPeriod(PERIOD, "tester");

    const laterTime = "2026-09-01T10:09:00.000Z";
    mocks.meta.mockResolvedValue({ ok: true, spreadsheetId: "SS1", modifiedTime: laterTime });
    mocks.read.mockResolvedValue(sheetPayload([gridRow(stay)], laterTime));
    await syncGooglePayrollPeriod(PERIOD, "tester");
    expect(loadPayrollSheetRemoved(PERIOD)).toContain("EMP-002");

    const again = "2026-09-01T10:15:00.000Z";
    mocks.meta.mockResolvedValue({ ok: true, spreadsheetId: "SS1", modifiedTime: again });
    mocks.write.mockClear();
    mocks.read.mockResolvedValue(sheetPayload([gridRow(stay), gridRow(gone)], again));
    await syncGooglePayrollPeriod(PERIOD, "tester");

    expect(loadPayroll(PERIOD).some((row) => row.id === "EMP-002")).toBe(false);
    expect(loadGooglePayrollRun(PERIOD)?.rows.some((row) => row.employeeId === "EMP-002")).toBe(false);
    expect(mocks.write).not.toHaveBeenCalled();
  });

  it("does not wipe payroll 1 when the sheet reads back empty", async () => {
    const stay = { employee_id: "EMP-001", payroll_row_id: "grow_a", code: "0001", name: "أحمد", baseSalary: "500" };
    mocks.meta.mockResolvedValue({ ok: true, spreadsheetId: "SS1", modifiedTime: NEW_TIME });
    mocks.read.mockResolvedValue(sheetPayload([gridRow(stay)], NEW_TIME));
    await syncGooglePayrollPeriod(PERIOD, "tester");
    const before = loadPayroll(PERIOD).length;

    const laterTime = "2026-09-01T10:11:00.000Z";
    mocks.meta.mockResolvedValue({ ok: true, spreadsheetId: "SS1", modifiedTime: laterTime });
    mocks.read.mockResolvedValue(sheetPayload([], laterTime));
    await syncGooglePayrollPeriod(PERIOD, "tester");

    expect(loadPayroll(PERIOD).length).toBe(before);
    expect(loadPayrollSheetRemoved(PERIOD)).toHaveLength(0);
  });

  it("reads a sheet with a shifted formula without rewriting or wiping it", async () => {
    const time = "2026-09-01T10:20:00.000Z";
    mocks.meta.mockResolvedValue({ ok: true, spreadsheetId: "SS1", modifiedTime: time });
    const payload = sheetPayload(
      [gridRow({ employee_id: "EMP-001", payroll_row_id: "grow_a", code: "0001", name: "أحمد", baseSalary: "200", net: "0" })],
      time,
    );
    const netIndex = googlePayrollColumns().findIndex((col) => col.key === "net");
    payload.sheets[0].rows[0][netIndex] = { input: "=L3-W3", formula: "=L3-W3", effective: "0" };
    mocks.read.mockResolvedValue(payload);
    await syncGooglePayrollPeriod(PERIOD, "tester");
    expect(mocks.write).not.toHaveBeenCalled();
    expect(loadPayroll(PERIOD).some((row) => row.id === "EMP-001" && row.name === "أحمد")).toBe(true);
  });

  it("forces a pull after linking even when modifiedTime is unchanged", async () => {
    mocks.meta.mockResolvedValue({ ok: true, spreadsheetId: "SS1", modifiedTime: OLD_TIME });
    mocks.read.mockResolvedValue(sheetPayload([gridRow({ employee_id: "EMP-001", code: "0001", name: "أحمد" })], OLD_TIME));
    await triggerGooglePayrollSync(PERIOD, "tester");
    expect(mocks.read).toHaveBeenCalledTimes(1);
  });
});
