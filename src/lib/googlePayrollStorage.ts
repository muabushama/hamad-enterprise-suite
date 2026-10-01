import { attendanceSummaryForPeriod } from "@/lib/payrollAttendance";
import { n } from "@/lib/islamPayrollEngine";
import { DEFAULT_EMPLOYEES, loadEmployees } from "@/lib/employeesStorage";
import { isPayrollDemoId } from "@/lib/payrollDemoData";
import { pickStoredRowForEmployee, payrollCodesMatch } from "@/lib/payrollRowMatch";
import { isPayrollIdentityRemoved, loadStoredPayrollRows, recomputeNet, type PayrollStoredRow } from "@/lib/payrollStorage";
import { compactStorageValue } from "@/lib/localStorageQuota";
import { markSystemDataActive } from "@/lib/systemDataBackup";

export const GOOGLE_PAYROLL_KEY = "erp_google_payroll_v1";
export const GOOGLE_PAYROLL_SETTINGS_KEY = "erp_google_payroll_settings_v1";
export const GOOGLE_PAYROLL_AUDIT_KEY = "erp_google_payroll_audit_v1";
export const GOOGLE_PAYROLL_SNAPSHOTS_KEY = "erp_google_payroll_snapshots_v1";
export const GOOGLE_PAYROLL_LIVE_KEY = "erp_google_payroll_live_v1";
export const ERP_GOOGLE_PAYROLL_EVENT = "erp-google-payroll-changed";

export type GooglePayrollStatus = "draft" | "review" | "approved" | "paid" | "cancelled";
export type GoogleSyncStatus = "SYNCED" | "PENDING" | "SYNCING" | "FAILED" | "CONFLICT";
export type GoogleSyncDirection = "push" | "pull" | "twoway";
export type GoogleChangeSource = "SYSTEM" | "GOOGLE_SHEETS" | "IMPORT" | "ADMIN_OVERRIDE";

export const GOOGLE_PAYROLL_STATUS_LABEL: Record<GooglePayrollStatus, string> = {
  draft: "مباشر",
  review: "مباشر",
  approved: "معتمد",
  paid: "مصروف",
  cancelled: "ملغى",
};

export type GooglePayrollRow = PayrollStoredRow & {
  employeeId: string;
  payrollRowId: string;
  paymentStatus?: string;
  paidAmount?: string;
  remainingAmount?: string;
  attendanceOriginalDays?: string;
  payrollOverrideDays?: string;
  overrideReason?: string;
  formulas?: Record<string, string>;
  computed?: Record<string, string>;
  rowHash?: string;
};

export type GooglePayrollRun = {
  periodKey: string;
  status: GooglePayrollStatus;
  spreadsheetId?: string;
  spreadsheetUrl?: string;
  spreadsheetTitle?: string;
  branch?: string;
  lastSystemUpdate?: string;
  lastGoogleUpdate?: string;
  lastSyncAt?: string;
  syncVersion: number;
  lastSyncedHash?: string;
  lastSyncedRows?: GooglePayrollRow[];
  syncStatus: GoogleSyncStatus;
  syncError?: string;
  autoCreated?: boolean;
  journalRef?: string;
  paidAt?: string;
  rows: GooglePayrollRow[];
};

export type GooglePayrollSettings = {
  connected: boolean;
  email?: string;
  accountName?: string;
  connectedAt?: string;
  autoSync: boolean;
  autoSyncMinutes: number;
  templateSpreadsheetId?: string;
};

export type GooglePayrollAudit = {
  id: string;
  at: string;
  by: string;
  action: string;
  direction?: GoogleSyncDirection;
  spreadsheetId?: string;
  periodKey?: string;
  rows?: number;
  cellsChanged?: number;
  success: boolean;
  detail?: string;
  source?: GoogleChangeSource;
  employeeId?: string;
  field?: string;
  oldValue?: string;
  newValue?: string;
};

export type GooglePayrollSnapshot = {
  id: string;
  periodKey: string;
  at: string;
  reason: string;
  spreadsheetId?: string;
  rows: GooglePayrollRow[];
  totals?: Record<string, number>;
};

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

let notifyTimer = 0;

/**
 * التنبيه كان بيتبعت متزامن جوه الكتابة، فأي مستمع بيكتب تاني كان يدخل في
 * استدعاء لا نهائي (Maximum call stack size exceeded). بقى مؤجّل ومجمّع.
 */
function notifyGooglePayrollChanged() {
  if (typeof window === "undefined") return;
  if (notifyTimer) return;
  notifyTimer = window.setTimeout(() => {
    notifyTimer = 0;
    window.dispatchEvent(new Event(ERP_GOOGLE_PAYROLL_EVENT));
  }, 0);
}

function writeJson(key: string, value: unknown) {
  markSystemDataActive();
  localStorage.setItem(key, compactStorageValue(key, JSON.stringify(value)));
  notifyGooglePayrollChanged();
}

export function defaultGooglePayrollSettings(): GooglePayrollSettings {
  return { connected: false, autoSync: false, autoSyncMinutes: 5 };
}

export function loadGooglePayrollSettings(): GooglePayrollSettings {
  return { ...defaultGooglePayrollSettings(), ...readJson(GOOGLE_PAYROLL_SETTINGS_KEY, {}) };
}

export function saveGooglePayrollSettings(next: GooglePayrollSettings) {
  writeJson(GOOGLE_PAYROLL_SETTINGS_KEY, next);
}

function loadAllRuns(): Record<string, GooglePayrollRun> {
  const parsed = readJson<Record<string, GooglePayrollRun>>(GOOGLE_PAYROLL_KEY, {});
  return parsed && typeof parsed === "object" ? parsed : {};
}

function saveAllRuns(runs: Record<string, GooglePayrollRun>) {
  writeJson(GOOGLE_PAYROLL_KEY, runs);
}

/**
 * شبكة أمان للكتابات اللي التخزين الممتلئ بيتجاهلها بصمت. الدفعة تفضل في
 * الذاكرة بدل ما تتبنى من أول وجديد كل مرة (اللي كان بيعمل استدعاء لا نهائي
 * ويرجّع الداتا القديمة على الشاشة). لو الكتابة نجحت مفيش أي نسخة محفوظة هنا.
 */
const runMemory = new Map<string, GooglePayrollRun>();

function runStamp(run?: GooglePayrollRun | null) {
  if (!run) return -1;
  const at = Date.parse(String(run.lastSystemUpdate || run.lastSyncAt || ""));
  return Number.isFinite(at) ? at : 0;
}

export function newerGooglePayrollRun(
  a?: GooglePayrollRun | null,
  b?: GooglePayrollRun | null,
): GooglePayrollRun | null {
  if (!a) return b || null;
  if (!b) return a;
  return runStamp(b) > runStamp(a) ? b : a;
}

export function listGooglePayrollPeriods(): string[] {
  return [...new Set([...Object.keys(loadAllRuns()), ...runMemory.keys()])].sort().reverse();
}

export function loadGooglePayrollRun(periodKey: string): GooglePayrollRun | null {
  const run = newerGooglePayrollRun(loadAllRuns()[periodKey], runMemory.get(periodKey));
  if (!run) return null;
  if (run.status !== "draft") return run;
  return { ...run, status: "review" };
}

export function saveGooglePayrollRun(run: GooglePayrollRun) {
  const next: GooglePayrollRun = {
    ...run,
    status: run.status === "draft" ? "review" : run.status,
    lastSystemUpdate: new Date().toISOString(),
  };
  const all = loadAllRuns();
  all[next.periodKey] = next;
  saveAllRuns(all);
  const landed = loadAllRuns()[next.periodKey];
  if (landed && landed.lastSystemUpdate === next.lastSystemUpdate) runMemory.delete(next.periodKey);
  else runMemory.set(next.periodKey, next);
}

export function newPayrollRowId() {
  return `grow_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function seedGooglePayrollRows(periodKey: string): GooglePayrollRow[] {
  // الشيت مصدر الصفوف — ملف الموظفين ما يزرعش باقي الكشف لوحده
  const stored = loadStoredPayrollRows(periodKey).filter(
    (row) => !row.isDemo && !isPayrollDemoId(row.id) && !isPayrollIdentityRemoved(periodKey, row.id, row.code),
  );
  return stored.map((match) => {
    const att = attendanceSummaryForPeriod(match.id, periodKey);
    const base = recomputeNet(
      {
        ...match,
        absenceDelayDays: match.absenceDelayDays || String(att.absenceDelayDays || 0),
        actualWorkDays: match.actualWorkDays || String(att.actualWorkDays || 0),
        periodKey,
      },
      periodKey,
    );
    return {
      ...base,
      employeeId: match.id,
      payrollRowId: newPayrollRowId(),
      paymentStatus: "غير مصروف",
      paidAmount: "0",
      remainingAmount: base.net || "0",
      attendanceOriginalDays: String(att.actualWorkDays || 0),
    };
  });
}

/** إنشاء شيت الفترة من ملف الموظفين، مع دمج قيم الفترة الحالية بالكود إن وُجدت */
export function buildGoogleRowsFromEmployees(
  periodKey: string,
  existingRows: Array<PayrollStoredRow | GooglePayrollRow> = [],
): GooglePayrollRow[] {
  const employees = loadEmployees(DEFAULT_EMPLOYEES).filter((emp) => !emp.isDemo && !isPayrollDemoId(emp.id));
  const stored = loadStoredPayrollRows(periodKey).filter((row) => !row.isDemo && !isPayrollDemoId(row.id));
  const pool = [...existingRows, ...stored];
  const used = new Set<string>();
  return employees.map((emp) => {
    const match = pickStoredRowForEmployee(pool, emp, used);
    if (match) used.add(match.id);
    const att = attendanceSummaryForPeriod(emp.id, periodKey);
    const salary = String(n(emp.salary) || 0);
    const prevGoogle = existingRows.find((row) => {
      const grow = row as GooglePayrollRow;
      return (
        grow.employeeId === emp.id ||
        payrollCodesMatch(grow.code, emp.salaryCode || emp.id) ||
        payrollCodesMatch(grow.id, emp.id)
      );
    }) as GooglePayrollRow | undefined;
    const base = recomputeNet(
      {
        ...(match || {}),
        id: emp.id,
        name: (match?.name && String(match.name).trim()) || emp.name,
        code: (match?.code && String(match.code).trim()) || emp.salaryCode || emp.id,
        jobTitle: (match?.jobTitle && String(match.jobTitle).trim()) || emp.position || "",
        baseSalary: match?.baseSalary ?? salary,
        absenceDelayDays: match?.absenceDelayDays || String(att.absenceDelayDays || 0),
        actualWorkDays: match?.actualWorkDays || String(att.actualWorkDays || 0),
        periodKey,
      },
      periodKey,
    );
    return {
      ...base,
      employeeId: emp.id,
      payrollRowId: prevGoogle?.payrollRowId || newPayrollRowId(),
      paymentStatus: prevGoogle?.paymentStatus || "غير مصروف",
      paidAmount: prevGoogle?.paidAmount || "0",
      remainingAmount: prevGoogle?.remainingAmount || base.net || "0",
      attendanceOriginalDays: String(att.actualWorkDays || 0),
    };
  });
}

const seedingPeriods = new Set<string>();

export function ensureGooglePayrollRun(periodKey: string): GooglePayrollRun {
  const existing = loadGooglePayrollRun(periodKey);
  if (existing) return existing;
  // حرس ضد إعادة الاستدعاء: لو الحفظ اتجاهل ما نفضلش نبني الدفعة من أول وجديد
  if (seedingPeriods.has(periodKey)) {
    return { periodKey, status: "review", syncVersion: 1, syncStatus: "SYNCED", rows: [] };
  }
  seedingPeriods.add(periodKey);
  try {
    const run: GooglePayrollRun = {
      periodKey,
      status: "review",
      syncVersion: 1,
      syncStatus: "SYNCED",
      rows: seedGooglePayrollRows(periodKey),
    };
    saveGooglePayrollRun(run);
    return loadGooglePayrollRun(periodKey) || run;
  } finally {
    seedingPeriods.delete(periodKey);
  }
}

export function isGooglePayrollLocked(status: GooglePayrollStatus) {
  return status === "approved" || status === "paid";
}

export function transitionGooglePayroll(
  periodKey: string,
  next: GooglePayrollStatus,
  by: string,
  detail?: string,
): GooglePayrollRun {
  const existing = ensureGooglePayrollRun(periodKey);
  if (existing.status === "paid" && next === "paid") {
    throw new Error("تم صرف مرتبات هذا الشهر مسبقاً في القسم 2");
  }
  const allowed: Record<GooglePayrollStatus, GooglePayrollStatus[]> = {
    draft: ["review", "approved", "cancelled"],
    review: ["approved", "cancelled"],
    approved: ["paid", "review"],
    paid: [],
    cancelled: ["review"],
  };
  if (!allowed[existing.status].includes(next)) {
    throw new Error(`لا يمكن التحويل من ${GOOGLE_PAYROLL_STATUS_LABEL[existing.status]} إلى ${GOOGLE_PAYROLL_STATUS_LABEL[next]}`);
  }
  const run: GooglePayrollRun = {
    ...existing,
    status: next,
    paidAt: next === "paid" ? new Date().toISOString() : existing.paidAt,
    syncStatus: next === "approved" || next === "paid" ? existing.syncStatus : existing.syncStatus,
  };
  saveGooglePayrollRun(run);
  appendGooglePayrollAudit({
    id: `aud_${Date.now()}`,
    at: new Date().toISOString(),
    by,
    action: next,
    periodKey,
    success: true,
    detail,
    source: "SYSTEM",
  });
  return run;
}

export function loadGooglePayrollAudit(): GooglePayrollAudit[] {
  const rows = readJson<GooglePayrollAudit[]>(GOOGLE_PAYROLL_AUDIT_KEY, []);
  return Array.isArray(rows) ? rows : [];
}

export function appendGooglePayrollAudit(row: GooglePayrollAudit) {
  const next = [row, ...loadGooglePayrollAudit()].slice(0, 40);
  writeJson(GOOGLE_PAYROLL_AUDIT_KEY, next);
}

export function saveGooglePayrollSnapshot(snap: GooglePayrollSnapshot) {
  const all = readJson<GooglePayrollSnapshot[]>(GOOGLE_PAYROLL_SNAPSHOTS_KEY, []);
  writeJson(GOOGLE_PAYROLL_SNAPSHOTS_KEY, [snap, ...(Array.isArray(all) ? all : [])].slice(0, 3));
}

export function loadGooglePayrollSnapshots(periodKey?: string): GooglePayrollSnapshot[] {
  const all = readJson<GooglePayrollSnapshot[]>(GOOGLE_PAYROLL_SNAPSHOTS_KEY, []);
  const rows = Array.isArray(all) ? all : [];
  return periodKey ? rows.filter((s) => s.periodKey === periodKey) : rows;
}

export function publishGooglePayrollLive(rows: GooglePayrollRow[], periodKey: string) {
  const existing = readJson<Record<string, GooglePayrollRow>>(GOOGLE_PAYROLL_LIVE_KEY, {});
  // صفوف الفترة تتكتب من جديد — الصف الممسوح من الشيت ما يفضلش ظاهر في كارت الموظف
  const next: Record<string, GooglePayrollRow> = {};
  for (const [key, value] of Object.entries(existing)) {
    if (!key.startsWith(`${periodKey}:`)) next[key] = value;
  }
  for (const row of rows) {
    if (!row.employeeId) continue;
    next[`${periodKey}:${row.employeeId}`] = row;
  }
  writeJson(GOOGLE_PAYROLL_LIVE_KEY, next);
}

export function loadGooglePayrollLive(employeeId: string, periodKey: string): GooglePayrollRow | undefined {
  const all = readJson<Record<string, GooglePayrollRow>>(GOOGLE_PAYROLL_LIVE_KEY, {});
  return all[`${periodKey}:${employeeId}`];
}

export function googlePayrollTotals(rows: GooglePayrollRow[]) {
  const sum = (key: keyof GooglePayrollRow) => rows.reduce((s, r) => s + n(String(r[key] ?? "0")), 0);
  return {
    employees: rows.length,
    totalBasic: Math.round(sum("baseSalary")),
    totalAllowances: Math.round(sum("allowance1")),
    totalBonus: Math.round(sum("bonuses")),
    totalOvertime: Math.round(sum("overtimePay")),
    totalGross: Math.round(sum("totalSalaryAllowances")),
    totalDeductions: Math.round(sum("totalDeductedPlusExtra")),
    totalTaxes: Math.round(sum("monthlyIncomeTax")),
    totalInsurance: Math.round(sum("insuranceAmount") + sum("companyInsurance")),
    totalAdvances: Math.round(sum("debtRepayment")),
    totalNet: Math.round(sum("net")),
  };
}
