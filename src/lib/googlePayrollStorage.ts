import { attendanceSummaryForPeriod } from "@/lib/payrollAttendance";
import { n } from "@/lib/islamPayrollEngine";
import { employeeSystemCode, loadEmployees, saveEmployees } from "@/lib/employeesStorage";
import { isPayrollDemoId } from "@/lib/payrollDemoData";
import { employeeMatchesPayrollCode, pickStoredRowForEmployee, payrollCodesMatch, uniqueRowsByPayrollIdentity } from "@/lib/payrollRowMatch";
import { isPayrollIdentityRemoved, loadStoredPayrollRows, markPayrollRowsRemoved, recomputeNet, type PayrollStoredRow } from "@/lib/payrollStorage";
import { compactStorageValue } from "@/lib/localStorageQuota";
import { GOOGLE_PAYROLL_RESET_PUSH_KEY, clearGooglePayrollCleared, markGooglePayrollCleared, markSystemDataActive } from "@/lib/systemDataBackup";
import { addTombstoneIds } from "@/lib/cloudSyncMerge";
import { dropPayrollLiveSnapshots } from "@/lib/payrollLiveSnapshot";
import { readBusinessRaw, writeBusinessRaw } from "@/lib/erpStore";

export const GOOGLE_PAYROLL_KEY = "erp_google_payroll_v1";
export const GOOGLE_PAYROLL_SETTINGS_KEY = "erp_google_payroll_settings_v1";
export const GOOGLE_PAYROLL_AUDIT_KEY = "erp_google_payroll_audit_v1";
export const GOOGLE_PAYROLL_SNAPSHOTS_KEY = "erp_google_payroll_snapshots_v1";
export const GOOGLE_PAYROLL_LIVE_KEY = "erp_google_payroll_live_v1";
export const GOOGLE_PAYROLL_WIPED_SHEETS_KEY = "erp_google_payroll_wiped_sheets_v1";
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
  /** رقم الصف في شيت Google وقت آخر سحب */
  sheetRow?: number;
  /** الصف عليه employee_id في العمود المخفي */
  sheetLinked?: boolean;
  rowColor?: string;
  isRed?: boolean;
};

export type GoogleSheetColumnMeta = {
  index: number;
  letter: string;
  key: string;
  header: string;
  headerColor?: string;
  isYellow: boolean;
  system: boolean;
  identity: boolean;
};

export type GoogleRedRow = {
  employeeId: string;
  code: string;
  name: string;
  sheetRow: number;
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
  /** عواميد الشيت زي ما هي عند العميل */
  sheetColumns?: GoogleSheetColumnMeta[];
  /** مفاتيح العواميد اللي عنوانها أصفر — بتظهر للموظف في حسابه */
  employeeVisibleKeys?: string[];
  sheetId?: number;
  sheetTab?: string;
  netHeader?: string;
  /** صفوف حمرا مستنية الحذف النهائي */
  redRows?: GoogleRedRow[];
};

/** أحدث دورة مربوطة بشيت — عشان كارت الموظف يعرف العواميد الصفرا */
export function loadLatestLinkedGoogleRun(periodKey?: string): GooglePayrollRun | null {
  if (periodKey) {
    const run = loadGooglePayrollRun(periodKey);
    if (run?.sheetColumns?.length) return run;
  }
  for (const key of listGooglePayrollPeriods()) {
    const run = loadGooglePayrollRun(key);
    if (run?.sheetColumns?.length) return run;
  }
  return null;
}

export type GooglePayrollSettings = {
  connected: boolean;
  email?: string;
  accountName?: string;
  connectedAt?: string;
  autoSync: boolean;
  autoSyncMinutes: number;
  templateSpreadsheetId?: string;
  lastSpreadsheetId?: string;
  lastSpreadsheetUrl?: string;
  lastSpreadsheetTitle?: string;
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
    const raw = readBusinessRaw(key);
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
  void writeBusinessRaw(key, compactStorageValue(key, JSON.stringify(value)));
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

export function rememberLinkedSpreadsheet(spreadsheetId: string, extra?: { url?: string; title?: string }) {
  const id = String(spreadsheetId || "").trim();
  if (!id) return;
  const settings = loadGooglePayrollSettings();
  saveGooglePayrollSettings({
    ...settings,
    lastSpreadsheetId: id,
    lastSpreadsheetUrl: extra?.url || settings.lastSpreadsheetUrl,
    lastSpreadsheetTitle: extra?.title || settings.lastSpreadsheetTitle,
  });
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
const writeGuardUntil = new Map<string, number>();

/** بعد كتابة النظام على الشيت، التسميع الحي ما يسحبش نسخة قديمة ويمسح الصفوف */
export function guardGooglePayrollWrite(periodKey: string, ms = 20000) {
  if (!periodKey) return;
  writeGuardUntil.set(periodKey, Date.now() + ms);
}

export function isGooglePayrollWriteGuarded(periodKey: string) {
  return Date.now() < (writeGuardUntil.get(periodKey) || 0);
}

export function clearGooglePayrollMemory() {
  runMemory.clear();
  writeGuardUntil.clear();
}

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
  const rows = uniqueRowsByPayrollIdentity(run.rows || []);
  const lastSyncedRows = uniqueRowsByPayrollIdentity(run.lastSyncedRows || []);
  return {
    ...run,
    status: run.status === "draft" ? "review" : run.status,
    rows,
    lastSyncedRows: lastSyncedRows.length ? lastSyncedRows : run.lastSyncedRows,
  };
}

export function saveGooglePayrollRun(run: GooglePayrollRun) {
  const next: GooglePayrollRun = {
    ...run,
    status: run.status === "draft" ? "review" : run.status,
    rows: uniqueRowsByPayrollIdentity(run.rows || []),
    lastSyncedRows: run.lastSyncedRows?.length ? uniqueRowsByPayrollIdentity(run.lastSyncedRows) : run.lastSyncedRows,
    lastSystemUpdate: new Date().toISOString(),
  };
  const all = loadAllRuns();
  all[next.periodKey] = next;
  saveAllRuns(all);
  const landed = loadAllRuns()[next.periodKey];
  if (landed && landed.lastSystemUpdate === next.lastSystemUpdate) runMemory.delete(next.periodKey);
  else runMemory.set(next.periodKey, next);
}

/** موظف جديد من قسم الموظفين يدخل كشف Google المحلي لو الفترة مربوطة */
export function upsertGooglePayrollEmployeeRow(
  periodKey: string,
  emp: { id: string; name: string; position?: string; salary?: string; salaryCode?: string },
  payrollRow?: PayrollStoredRow,
) {
  const run = loadGooglePayrollRun(periodKey);
  if (!run) return;
  const code = employeeSystemCode(emp);
  const idx = run.rows.findIndex(
    (row) =>
      row.employeeId === emp.id ||
      payrollCodesMatch(row.code, code) ||
      payrollCodesMatch(row.id, emp.id),
  );
  const salary = payrollRow?.baseSalary ?? String(n(emp.salary) || 0);
  const prev = idx >= 0 ? run.rows[idx] : undefined;
  const base = recomputeNet(
    {
      ...(prev || {}),
      ...(payrollRow || {}),
      id: emp.id,
      name: emp.name || prev?.name || "",
      code,
      jobTitle: payrollRow?.jobTitle || emp.position || prev?.jobTitle || "",
      baseSalary: salary,
      periodKey,
    },
    periodKey,
  );
  const nextRow: GooglePayrollRow = {
    ...base,
    employeeId: emp.id,
    id: emp.id,
    payrollRowId: prev?.payrollRowId || newPayrollRowId(),
    paymentStatus: prev?.paymentStatus || "غير مصروف",
    paidAmount: prev?.paidAmount || "0",
    remainingAmount: prev?.remainingAmount || base.net || "0",
    attendanceOriginalDays: prev?.attendanceOriginalDays,
    source: "system",
    updatedAtMs: Date.now(),
    rowVersion: Number(prev?.rowVersion || payrollRow?.rowVersion || 0) + 1,
  };
  const rows = idx >= 0 ? run.rows.map((row, i) => (i === idx ? nextRow : row)) : [...run.rows, nextRow];
  clearGooglePayrollCleared();
  saveGooglePayrollRun({ ...run, rows });
  publishGooglePayrollLive(rows, periodKey);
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
  const employees = loadEmployees([]).filter((emp) => !emp.isDemo && !isPayrollDemoId(emp.id));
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
        code: employeeSystemCode(emp),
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
      rows: [],
    };
    saveGooglePayrollRun(run);
    return loadGooglePayrollRun(periodKey) || run;
  } finally {
    seedingPeriods.delete(periodKey);
  }
}

/** يسحب كود الموظف من ملف الموظفين ويكتبه على صف الكشف من غير ما يلمس الأرقام */
export function alignGooglePayrollCodesFromEmployees(periodKey: string): number {
  const run = loadGooglePayrollRun(periodKey);
  if (!run?.rows.length) return 0;
  const employees = loadEmployees([]);
  if (!employees.length) return 0;
  let changed = 0;
  const rows = run.rows.map((row) => {
    const emp =
      employees.find((item) => item.id === row.employeeId || item.id === row.id) ||
      employees.find((item) => employeeMatchesPayrollCode(item, row.code) || employeeMatchesPayrollCode(item, row.id));
    if (!emp) return row;
    const code = employeeSystemCode(emp);
    if (row.code === code && row.employeeId === emp.id) return row;
    changed += 1;
    return { ...row, code, employeeId: emp.id };
  });
  if (!changed) return 0;
  saveGooglePayrollRun({ ...run, rows });
  publishGooglePayrollLive(rows, periodKey);
  return changed;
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
  writeJson(GOOGLE_PAYROLL_SNAPSHOTS_KEY, [snap, ...(Array.isArray(all) ? all : [])].slice(0, 1));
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

export function loadWipedGoogleSpreadsheetIds(): string[] {
  const parsed = readJson<string[]>(GOOGLE_PAYROLL_WIPED_SHEETS_KEY, []);
  return Array.isArray(parsed) ? parsed.filter(Boolean) : [];
}

export function isWipedGoogleSpreadsheet(spreadsheetId?: string | null) {
  const id = String(spreadsheetId || "").trim();
  return Boolean(id && loadWipedGoogleSpreadsheetIds().includes(id));
}

function rememberWipedGoogleSpreadsheets(ids: string[]) {
  const next = [...new Set([...loadWipedGoogleSpreadsheetIds(), ...ids.map((id) => String(id || "").trim()).filter(Boolean)])];
  writeJson(GOOGLE_PAYROLL_WIPED_SHEETS_KEY, next);
}

/** يمسح كشف رفع شيت المرتبات نهائيًا ويمنع رجوع الصفوف القديمة من الشيت أو السحابة */
export function wipeGooglePayrollSection(): { employeeIds: string[]; spreadsheetIds: string[] } {
  const runs = { ...loadAllRuns() };
  for (const [key, run] of runMemory.entries()) {
    if (!runs[key] || runStamp(run) >= runStamp(runs[key])) runs[key] = run;
  }
  const employeeIds = new Set<string>();
  const codes = new Set<string>();
  const spreadsheetIds: string[] = [];
  for (const [periodKey, run] of Object.entries(runs)) {
    if (run.spreadsheetId) spreadsheetIds.push(run.spreadsheetId);
    const ids = (run.rows || []).flatMap((row) => [row.employeeId, row.id, row.payrollRowId, row.code]).filter(Boolean) as string[];
    for (const id of ids) {
      if (id.startsWith("grow_")) continue;
      employeeIds.add(id);
      codes.add(id);
    }
    markPayrollRowsRemoved(periodKey, ids);
  }
  rememberWipedGoogleSpreadsheets(spreadsheetIds);
  addTombstoneIds("erp_employees_v1", [...employeeIds]);
  const kept = loadEmployees([]).filter(
    (emp) => !employeeIds.has(emp.id) && ![...codes].some((code) => employeeMatchesPayrollCode(emp, code)),
  );
  saveEmployees(kept);
  for (const id of employeeIds) dropPayrollLiveSnapshots({ id, salaryCode: id });
  clearGooglePayrollMemory();
  writeJson(GOOGLE_PAYROLL_KEY, {});
  writeJson(GOOGLE_PAYROLL_AUDIT_KEY, []);
  writeJson(GOOGLE_PAYROLL_SNAPSHOTS_KEY, []);
  writeJson(GOOGLE_PAYROLL_LIVE_KEY, {});
  if (typeof localStorage !== "undefined") {
    localStorage.setItem(GOOGLE_PAYROLL_RESET_PUSH_KEY, "pending");
  }
  markGooglePayrollCleared();
  return { employeeIds: [...employeeIds], spreadsheetIds };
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
