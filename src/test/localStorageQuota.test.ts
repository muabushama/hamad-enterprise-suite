import { beforeEach, describe, expect, it } from "vitest";
import {
  compactLiveSnapshotsValue,
  compactPayrollRunsValue,
  compactStorageValue,
} from "@/lib/localStorageQuota";
import { currentPeriodKey, savePayroll, type PayrollStoredRow } from "@/lib/payrollStorage";
import { loadPayrollLiveSnapshot, PAYROLL_LIVE_SNAPSHOT_KEY, publishPayrollLiveSnapshots } from "@/lib/payrollLiveSnapshot";
import { DEFAULT_EMPLOYEES, saveEmployees } from "@/lib/employeesStorage";
import { ensureGooglePayrollRun, loadGooglePayrollRun, saveGooglePayrollRun } from "@/lib/googlePayrollStorage";

function period(offset: number) {
  const now = new Date();
  const date = new Date(now.getFullYear(), now.getMonth() + offset, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function row(partial?: Partial<PayrollStoredRow>): PayrollStoredRow {
  return {
    id: "payrow_quota",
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

describe("localStorage quota compact", () => {
  beforeEach(() => {
    localStorage.clear();
    saveEmployees(DEFAULT_EMPLOYEES.map((emp) => (emp.id === "EMP-001" ? { ...emp, salaryCode: "0001" } : emp)));
  });

  it("keeps recent payroll runs and drops old months", () => {
    const runs: Record<string, { periodKey: string; audit: number[]; settingsSnapshot: string; rows: Array<{ extra: Record<string, string> }> }> = {};
    for (let i = 0; i < 18; i += 1) {
      const key = period(-i);
      runs[key] = {
        periodKey: key,
        audit: Array.from({ length: 40 }, (_, n) => n),
        settingsSnapshot: "fat",
        rows: [{ extra: { note: "ok", __junk: "drop", __f_net: "keep" } }],
      };
    }
    const compacted = JSON.parse(compactPayrollRunsValue(JSON.stringify(runs))) as typeof runs;
    expect(Object.keys(compacted).length).toBeLessThanOrEqual(12);
    expect(compacted[period(0)]?.settingsSnapshot).toBe("fat");
    expect(compacted[period(0)]?.audit).toHaveLength(12);
    expect(compacted[period(0)]?.rows[0].extra.__f_net).toBe("keep");
    expect(compacted[period(0)]?.rows[0].extra.__junk).toBeUndefined();
    expect(compacted[period(-15)]).toBeUndefined();
  });

  it("stores one live snapshot per employee instead of one per alias", () => {
    const periodKey = currentPeriodKey();
    const legacy = [
      { id: "EMP-001", employeeId: "EMP-001", periodKey, updatedAtMs: 1, row: row({ id: "payrow_quota" }) },
      { id: "0001", employeeId: "0001", periodKey, updatedAtMs: 2, row: row({ id: "payrow_quota", baseSalary: "9000" }) },
      { id: "EMP-001", employeeId: "EMP-001", periodKey: period(-8), updatedAtMs: 3, row: row({ id: "old" }) },
    ];
    const compacted = JSON.parse(compactLiveSnapshotsValue(JSON.stringify(legacy))) as {
      v: number;
      items: Array<{ employeeId: string; periodKey: string; aliases: string[] }>;
    };
    expect(compacted.v).toBe(2);
    expect(compacted.items.every((item) => item.periodKey === period(0) || item.periodKey === period(-1))).toBe(true);
    expect(compacted.items.some((item) => item.aliases?.includes("EMP-001") || item.employeeId === "EMP-001" || item.employeeId === "0001")).toBe(true);
    expect(compacted.items.some((item) => item.periodKey === period(-8))).toBe(false);
  });

  it("looks up the live snapshot by employee id or salary code", () => {
    const periodKey = currentPeriodKey();
    publishPayrollLiveSnapshots([row({ baseSalary: "7777", allowance1: "120" })], periodKey);
    expect(loadPayrollLiveSnapshot("EMP-001", periodKey)?.baseSalary).toBe("7777");
    expect(loadPayrollLiveSnapshot("0001", periodKey)?.allowance1).toBe("120");
    const stored = JSON.parse(localStorage.getItem(PAYROLL_LIVE_SNAPSHOT_KEY) || "{}") as { items?: unknown[] };
    expect(stored.items).toHaveLength(1);
  });

  it("does not throw when live snapshot storage is full", () => {
    const periodKey = currentPeriodKey();
    const proto = Storage.prototype;
    const original = proto.setItem;
    let calls = 0;
    proto.setItem = function setItem(this: Storage, key: string, value: string) {
      calls += 1;
      if (String(key) === PAYROLL_LIVE_SNAPSHOT_KEY) {
        const err = new Error("quota");
        err.name = "QuotaExceededError";
        throw err;
      }
      return original.call(this, key, value);
    };
    try {
      expect(() => publishPayrollLiveSnapshots([row()], periodKey)).not.toThrow();
      expect(loadPayrollLiveSnapshot("EMP-001", periodKey)?.id || loadPayrollLiveSnapshot("0001", periodKey)).toBeTruthy();
      void calls;
    } finally {
      proto.setItem = original;
    }
  });

  it("trims google payroll runs so the key cannot fill the storage", () => {
    const runs: Record<string, unknown> = {};
    for (let i = 0; i < 18; i += 1) {
      runs[period(-i)] = {
        periodKey: period(-i),
        rows: [{ id: "EMP-001", extra: { __v_net: "keep", __junk: "drop" }, formulas: { net: "=N3-Y3" }, computed: { net: "10" } }],
        lastSyncedRows: [{ id: "EMP-001", extra: { __v_net: "keep" } }],
      };
    }
    const compacted = JSON.parse(compactStorageValue("erp_google_payroll_v1", JSON.stringify(runs))) as Record<
      string,
      { rows: Array<{ extra?: Record<string, string>; formulas?: unknown; computed?: unknown }>; lastSyncedRows?: unknown }
    >;
    expect(Object.keys(compacted).length).toBeLessThanOrEqual(12);
    expect(compacted[period(-15)]).toBeUndefined();
    expect(compacted[period(0)].rows[0].extra?.__v_net).toBe("keep");
    expect(compacted[period(0)].rows[0].extra?.__junk).toBeUndefined();
    expect(compacted[period(0)].rows[0].formulas).toBeDefined();
    expect(compacted[period(0)].lastSyncedRows).toHaveLength(1);
    expect(compacted[period(-8)].rows[0].formulas).toBeUndefined();
    expect(compacted[period(-8)].lastSyncedRows).toBeUndefined();
  });

  it("keeps the google run usable when the storage write is dropped", () => {
    const periodKey = currentPeriodKey();
    const proto = Storage.prototype;
    const original = proto.setItem;
    let ensureCalls = 0;
    proto.setItem = function setItem(this: Storage, key: string, value: string) {
      if (String(key) === "erp_google_payroll_v1") return; // نفس سلوك التخزين الممتلئ
      return original.call(this, key, value);
    };
    try {
      const first = ensureGooglePayrollRun(periodKey);
      ensureCalls += 1;
      expect(loadGooglePayrollRun(periodKey)?.periodKey).toBe(periodKey);
      saveGooglePayrollRun({ ...first, spreadsheetId: "SS-MEM" });
      expect(ensureGooglePayrollRun(periodKey).spreadsheetId).toBe("SS-MEM");
      expect(ensureCalls).toBe(1);
    } finally {
      proto.setItem = original;
    }
  });

  it("trims old tombstones and drops bulky outbox copies", () => {
    const old = Date.now() - 400 * 24 * 60 * 60 * 1000;
    const fresh = Date.now();
    const tombstones = compactStorageValue(
      "erp_sync_tombstones_v1",
      JSON.stringify({
        erp_attendance_v2: { keep: fresh, drop: old },
      }),
    );
    const parsed = JSON.parse(tombstones) as { erp_attendance_v2?: Record<string, number> };
    expect(parsed.erp_attendance_v2?.keep).toBe(fresh);
    expect(parsed.erp_attendance_v2?.drop).toBeUndefined();

    const outbox = JSON.parse(
      compactStorageValue(
        "erp_cloud_sync_outbox_v1",
        JSON.stringify({
          erp_attendance_v2: { kind: "set", value: "[]", updated_at_ms: 1 },
          erp_payroll_live_employees_v1: { kind: "set", value: "{\"fat\":true}", updated_at_ms: 1 },
        }),
      ),
    ) as Record<string, unknown>;
    expect(outbox.erp_attendance_v2).toBeDefined();
    expect(outbox.erp_payroll_live_employees_v1).toBeUndefined();
  });

  it("compacts google audit and snapshots keys", () => {
    const audit = Array.from({ length: 80 }, (_, i) => ({ id: i }));
    expect(JSON.parse(compactStorageValue("erp_google_payroll_audit_v1", JSON.stringify(audit)))).toHaveLength(40);
    const snaps = Array.from({ length: 10 }, (_, i) => ({ id: i }));
    expect(JSON.parse(compactStorageValue("erp_google_payroll_snapshots_v1", JSON.stringify(snaps)))).toHaveLength(3);
  });

  it("still saves payroll after a live snapshot quota error", () => {
    const proto = Storage.prototype;
    const original = proto.setItem;
    proto.setItem = function setItem(this: Storage, key: string, value: string) {
      if (String(key) === PAYROLL_LIVE_SNAPSHOT_KEY) {
        const err = new Error("quota");
        err.name = "QuotaExceededError";
        throw err;
      }
      return original.call(this, key, value);
    };
    try {
      expect(() => savePayroll([row({ baseSalary: "2222" })], currentPeriodKey())).not.toThrow();
    } finally {
      proto.setItem = original;
    }
  });
});
