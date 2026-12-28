import { n } from "@/lib/islamPayrollEngine";
import { clearGooglePayrollCleared } from "@/lib/systemDataBackup";
import {
  currentPeriodKey,
  clearPayrollSheetRemoved,
  isPayrollIdentityRemoved,
  loadPayroll,
  markPayrollRowsRemoved,
  recomputeNet,
  savePayroll,
  unmarkPayrollIdentity,
  type PayrollStoredRow,
} from "@/lib/payrollStorage";
import { isPayrollLocked, loadPayrollRun, transitionPayrollRun } from "@/lib/payrollIslamStorage";
import { ensureEmployeesFromPayrollRows, syncSheetPayrollToEmployees } from "@/lib/payrollEmployeeEnsure";
import { linkPayrollRowToEmployee } from "@/lib/payrollEmployeeSync";
import { payrollCodesMatch, payrollRowMatchesEmployee, uniqueRowsByPayrollIdentity } from "@/lib/payrollRowMatch";
import {
  GOOGLE_DATA_START_ROW,
  GOOGLE_NET_HEADER_DEFAULT,
  GOOGLE_PAYROLL_SHEET_NAME,
  GOOGLE_SYSTEM_COLUMNS,
  googlePayrollColumns,
  isGoogleIdentityKey,
  requiredGoogleColumnKeys,
} from "@/lib/googlePayrollColumns";
import {
  applyPayrollValueOverrides,
  FORMULA_EXTRA_PREFIX,
  isPayrollCoreKey,
  isPayrollTextKey,
  valueOverrideKey,
} from "@/lib/payrollSheetLayout";
import {
  isFormulaError,
  previewGoogleSync,
  rowContentHash,
  runRowsHash,
  type GoogleFieldChange,
  type GoogleSyncPreview,
} from "@/lib/googlePayrollDiff";
import {
  alignGooglePayrollCodesFromEmployees,
  appendGooglePayrollAudit,
  buildGoogleRowsFromEmployees,
  ensureGooglePayrollRun,
  googlePayrollTotals,
  isGooglePayrollLocked,
  listGooglePayrollPeriods,
  guardGooglePayrollWrite,
  isGooglePayrollWriteGuarded,
  isWipedGoogleSpreadsheet,
  loadGooglePayrollRun,
  loadGooglePayrollSettings,
  newPayrollRowId,
  publishGooglePayrollLive,
  rememberLinkedSpreadsheet,
  saveGooglePayrollRun,
  saveGooglePayrollSettings,
  saveGooglePayrollSnapshot,
  type GooglePayrollRow,
  type GooglePayrollRun,
  type GoogleRedRow,
  type GoogleSyncDirection,
} from "@/lib/googlePayrollStorage";
import {
  appendGoogleSheetEmployee,
  dedupeGoogleSheetEmployees,
  createGooglePayrollSpreadsheet,
  duplicateGooglePayrollSpreadsheet,
  googleApiError,
  googleSheetModifiedTime,
  googleSheetsOpenUrl,
  isGoogleAuthError,
  readGooglePayrollSpreadsheet,
  writeGoogleSheetCells,
  writeGooglePayrollSpreadsheet,
  type GoogleSheetTarget,
  type GoogleSheetValues,
} from "@/lib/googlePayrollApi";
import {
  buildGoogleDataRows,
  buildGoogleHeaderRows,
  googleSheetTitle,
  parseGoogleGrid,
  parseGooglePayrollXlsx,
  stripLegacyGoogleFormulas,
} from "@/lib/googlePayrollSheet";
import {
  isIncomingPayrollRowStale,
  payrollRowContentKey,
  payrollRowVersion,
  stampRowsAuthoritative,
  type PayrollRowSource,
} from "@/lib/payrollRowVersion";
import { isEmployeePurged, unmarkEmployeesPurged } from "@/lib/hrPurgedEmployees";
import { unmarkTombstoneIds } from "@/lib/cloudSyncMerge";
import { employeeSystemCode, loadEmployees } from "@/lib/employeesStorage";
import { isPayrollDemoId } from "@/lib/payrollDemoData";
import { systemColumnValues } from "@/lib/employeeSalaryLedger";
import { appendPayrollSyncLog } from "@/lib/payrollSyncLog";
import { holdPayrollSheetSync, pinLocalSyncKey, releasePayrollSheetSync } from "@/lib/cloudSync";

export type GoogleSyncResult = {
  run: GooglePayrollRun;
  preview: GoogleSyncPreview;
  conflicts: GoogleFieldChange[];
  applied: boolean;
};

function snapshot(run: GooglePayrollRun, reason: string) {
  saveGooglePayrollSnapshot({
    id: `snap_${Date.now()}`,
    periodKey: run.periodKey,
    at: new Date().toISOString(),
    reason,
    spreadsheetId: run.spreadsheetId,
    rows: run.rows,
    totals: googlePayrollTotals(run.rows),
  });
}

function withRecomputed(rows: GooglePayrollRow[], periodKey: string): GooglePayrollRow[] {
  return rows.map((row) => {
    const next = recomputeNet(row, periodKey);
    const computed = row.computed || {};
    const overlay: Record<string, unknown> = { ...next };
    for (const [key, value] of Object.entries(computed)) {
      if (!value || isFormulaError(String(value))) continue;
      overlay[key] = value;
    }
    return {
      ...row,
      ...next,
      ...overlay,
      employeeId: row.employeeId,
      payrollRowId: row.payrollRowId,
      formulas: row.formulas,
      computed: row.computed,
      paymentStatus: unpaidLabel(row.paymentStatus),
      paidAmount: row.paidAmount,
      remainingAmount: row.remainingAmount || String(overlay.net ?? next.net),
    };
  });
}

function unpaidLabel(status?: string) {
  const value = String(status || "").trim();
  if (!value || value === "مسودة" || value === "draft") return "غير مصروف";
  return value;
}

function matchMainPayrollRow(stored: PayrollStoredRow, grow: GooglePayrollRow) {
  if (stored.id === grow.payrollRowId || stored.id === grow.employeeId || stored.id === grow.id) return true;
  return payrollRowMatchesEmployee(stored, {
    id: grow.employeeId || grow.id,
    name: grow.name,
    salaryCode: grow.code,
  });
}

/**
 * أعمدة Google وأعمدة المرتبات 1 ترتيبها مختلف، فمعادلات الشيت مش صالحة هناك.
 * بنثبّت القيمة الظاهرة في Google كـ value override عشان إعادة الحساب ما تغيّرهاش.
 */
function payrollOneRowFromGoogle(grow: GooglePayrollRow): Record<string, unknown> {
  const extra: Record<string, string> = {};
  for (const [key, value] of Object.entries(grow.extra || {})) {
    if (String(key).startsWith(FORMULA_EXTRA_PREFIX)) continue;
    extra[key] = String(value);
  }
  const computed = grow.computed || {};
  for (const key of Object.keys(computed)) {
    if (isGoogleIdentityKey(key) || !isPayrollCoreKey(key) || isPayrollTextKey(key)) continue;
    const value = String(computed[key] ?? "");
    if (!value || isFormulaError(value)) continue;
    extra[valueOverrideKey(key)] = value;
  }
  const { formulas: _formulas, computed: _computed, ...rest } = grow;
  return { ...rest, extra };
}

/** الصف اللي اتشال من شيت الفترة ما يتكتبش تاني في Google */
export function withoutRemovedPayrollRows(periodKey: string, rows: GooglePayrollRow[]): GooglePayrollRow[] {
  return rows.filter((row) => !isPayrollIdentityRemoved(periodKey, row.employeeId, row.id, row.payrollRowId, row.code));
}

function tombstoneIdsForRow(row: { employeeId?: string; id?: string; payrollRowId?: string; code?: string }): string[] {
  return [row.employeeId, row.id, row.payrollRowId, row.code].filter((value): value is string => Boolean(value));
}

/**
 * حذف مؤكد من الشيت: صف واحد أو ربع القائمة على الأكثر.
 * قراءة ناقصة أو شيت فاضي ما تمسحش الموظفين.
 */
export function confirmedGoogleDeletes(
  lastSynced: GooglePayrollRow[],
  keptParsed: GooglePayrollRow[],
  googleHadData: boolean,
): GooglePayrollRow[] {
  if (!googleHadData || !keptParsed.length || !lastSynced.length) return [];
  const missing = lastSynced.filter((prev) => !keptParsed.some((row) => sameGooglePayrollRow(prev, row)));
  const limit = Math.max(1, Math.floor(lastSynced.length * 0.25));
  if (!missing.length || missing.length > limit || missing.length >= lastSynced.length) return [];
  return missing;
}

/** نفس الصف في الشيت — بالكود أو معرّف الموظف أو معرّف السطر */
export function sameGooglePayrollRow(a: GooglePayrollRow, b: GooglePayrollRow) {
  if (a.employeeId && b.employeeId && a.employeeId === b.employeeId) return true;
  if (a.payrollRowId && b.payrollRowId && a.payrollRowId === b.payrollRowId) return true;
  if (a.code && b.code && payrollCodesMatch(a.code, b.code)) return true;
  return false;
}

function googleRowsForEmployeeSync(googleRows: GooglePayrollRow[], next: PayrollStoredRow[]): GooglePayrollRow[] {
  return googleRows.map((grow) => {
    const applied = next.find((row) => matchMainPayrollRow(row, grow));
    return {
      ...grow,
      name: applied?.name || grow.name,
      jobTitle: applied?.jobTitle || grow.jobTitle,
      baseSalary: applied?.baseSalary || grow.computed?.baseSalary || grow.baseSalary,
      computed: grow.computed,
    };
  });
}

async function commitGoogleRowsToEmployees(
  periodKey: string,
  googleRows: GooglePayrollRow[],
  options?: { replace?: boolean; deleted?: GooglePayrollRow[]; source?: PayrollRowSource; actor?: string },
) {
  holdPayrollSheetSync();
  pinLocalSyncKey("erp_employees_v1");
  try {
    const next = applyGoogleRowsToMainPayroll(periodKey, googleRows, options);
    await syncSheetPayrollToEmployees(googleRowsForEmployeeSync(googleRows, next), { fromLiveSheet: true });
    return next;
  } finally {
    releasePayrollSheetSync();
  }
}

function importLiveSheetEmployees(rows: GooglePayrollRow[]) {
  ensureEmployeesFromPayrollRows(
    rows.map((row) => ({
      ...row,
      id: row.employeeId || row.id,
      employeeId: row.employeeId,
      name: String(row.name || "").replace(/\s+/g, " ").trim(),
      jobTitle: String(row.jobTitle || "").trim(),
      baseSalary: String(row.computed?.baseSalary || row.baseSalary || "").trim(),
    })),
    { fromLiveSheet: true },
  );
}

/** بعد حفظ Google Sheets: الأرقام تدخل كشف المرتبات 1 وصفحة الموظف فورًا */
export function applyGoogleRowsToMainPayroll(
  periodKey: string,
  googleRows: GooglePayrollRow[],
  options?: { replace?: boolean; deleted?: GooglePayrollRow[]; source?: PayrollRowSource; actor?: string },
) {
  const current = loadPayroll(periodKey);
  const used = new Set<string>();
  const deletedIds = new Set<string>();
  for (const gone of options?.deleted || []) {
    if (!gone) continue;
    if (gone.employeeId) deletedIds.add(gone.employeeId);
    if (gone.id) deletedIds.add(gone.id);
    for (const row of current) {
      if (matchMainPayrollRow(row, gone)) deletedIds.add(row.id);
    }
  }
  const source = options?.source || (options?.replace ? "xlsx" : "google_sheet");
  const next: PayrollStoredRow[] = [];
  for (const grow of googleRows) {
    if (!grow || grow.isDemo) continue;
    if (isPayrollIdentityRemoved(periodKey, grow.employeeId, grow.id, grow.payrollRowId, grow.code)) continue;
    if (deletedIds.has(grow.employeeId) || deletedIds.has(grow.id)) continue;
    const existing = current.find((row) => matchMainPayrollRow(row, grow));
    if (existing && !options?.replace && isIncomingPayrollRowStale(existing, grow)) {
      used.add(existing.id);
      next.push(existing);
      appendPayrollSyncLog({
        at: new Date().toISOString(),
        periodKey,
        employeeId: existing.id,
        source,
        action: "reject",
        oldVersion: payrollRowVersion(existing),
        newVersion: payrollRowVersion(grow),
        rejected: true,
        detail: "رفض نسخة أقدم من Google",
      });
      continue;
    }
    if (existing) used.add(existing.id);
    const fromGoogle = payrollOneRowFromGoogle(grow);
    const merged = recomputeNet(
      {
        ...(existing || {}),
        ...fromGoogle,
        id: existing?.id || grow.employeeId || grow.payrollRowId || grow.id,
        extra: {
          ...(existing?.extra || {}),
          ...(fromGoogle.extra as Record<string, string>),
        },
        periodKey,
        rowVersion: grow.rowVersion ?? existing?.rowVersion,
        updatedAtMs: grow.updatedAtMs ?? existing?.updatedAtMs,
        updatedBy: grow.updatedBy || options?.actor || existing?.updatedBy,
        source: grow.source || source,
      } as PayrollStoredRow,
      periodKey,
    );
    next.push(applyPayrollValueOverrides(merged));
  }
  if (options?.replace) {
    const leftover = current
      .filter((row) => !used.has(row.id) && !row.isDemo && !next.some((kept) => kept.id === row.id))
      .flatMap((row) => [row.id, row.code]);
    markPayrollRowsRemoved(periodKey, [...deletedIds, ...leftover.filter(Boolean)]);
  } else {
    for (const row of current) {
      if (used.has(row.id) || row.isDemo || deletedIds.has(row.id) || isPayrollIdentityRemoved(periodKey, row.id, row.code)) continue;
      next.push(row);
    }
    if (deletedIds.size) markPayrollRowsRemoved(periodKey, [...deletedIds]);
  }
  savePayroll(next, periodKey, { stamp: false, source, actor: options?.actor });
  for (const row of next) {
    if (row.isDemo) continue;
    linkPayrollRowToEmployee(row);
  }
  void syncSheetPayrollToEmployees(googleRowsForEmployeeSync(googleRows, next));
  return next;
}

export function linkImportedGoogleRows(parsed: GooglePayrollRow[], previous: GooglePayrollRow[]): GooglePayrollRow[] {
  const linked = ensureEmployeesFromPayrollRows(parsed, { fromLiveSheet: true });
  return parsed.map((row, index) => {
    const emp = linked[index];
    const prev =
      previous.find((p) => emp && p.employeeId === emp.id) ||
      previous.find((p) => payrollCodesMatch(p.code, row.code) || p.payrollRowId === row.payrollRowId);
    const employeeId = emp?.id || row.employeeId || row.code || `unlinked_${index}`;
    return {
      ...row,
      id: employeeId,
      employeeId,
      payrollRowId: prev?.payrollRowId || row.payrollRowId || newPayrollRowId(),
      code: emp?.id || row.code || "",
      name: row.name || emp?.name || "",
    };
  });
}

export async function importGooglePayrollXlsx(periodKey: string, buffer: ArrayBuffer | Uint8Array, actor: string) {
  const run = ensureGooglePayrollRun(periodKey);
  if (run.spreadsheetId && !isWipedGoogleSpreadsheet(run.spreadsheetId)) {
    throw new Error("الفترة دي مربوطة بشيت Google — الشيت هو المرجع، عدّل فيه مباشرة بدل رفع ملف Excel.");
  }
  const googleRun: GooglePayrollRun =
    run.status === "paid" || run.status === "approved"
      ? { ...run, status: "review" }
      : run;
  const parsed = parseGooglePayrollXlsx(buffer, periodKey);
  if (!parsed.rows.length) throw new Error("الملف فاضي أو مفيش صفوف موظفين");
  const cleaned = stripLegacyGoogleFormulas(parsed.rows).rows;
  const rows = stampRowsAuthoritative(
    run.rows,
    withRecomputed(linkImportedGoogleRows(cleaned, run.rows), periodKey),
    "xlsx",
    actor,
  );
  unmarkPayrollIdentity(
    periodKey,
    ...rows.flatMap((row) => [row.employeeId, row.id, row.payrollRowId, row.code]),
  );
  snapshot(googleRun, "before-xlsx-import");
  const payrollRun = loadPayrollRun(periodKey);
  if (payrollRun && isPayrollLocked(payrollRun.status)) {
    try {
      transitionPayrollRun(periodKey, "review", actor, "رفع شيت مرتبات");
    } catch {
      /* نكمل التسميع حتى لو الحالة ما اتفكتش */
    }
  }
  const next: GooglePayrollRun = {
    ...googleRun,
    status: googleRun.status === "draft" ? "review" : googleRun.status,
    rows,
    lastSyncAt: new Date().toISOString(),
    lastSystemUpdate: new Date().toISOString(),
    lastSyncedHash: runRowsHash(rows),
    lastSyncedRows: rows,
    syncStatus: "SYNCED",
    syncVersion: (run.syncVersion || 1) + 1,
    syncError: undefined,
  };
  saveGooglePayrollRun(next);
  publishGooglePayrollLive(next.rows, periodKey);
  await commitGoogleRowsToEmployees(periodKey, next.rows, { replace: true, source: "xlsx", actor });
  appendPayrollSyncLog({
    at: new Date().toISOString(),
    periodKey,
    source: "xlsx",
    action: "xlsx_import",
    newVersion: next.syncVersion,
    detail: `رفع شيت Excel — ${next.rows.length} موظف`,
  });
  appendGooglePayrollAudit({
    id: `aud_${Date.now()}`,
    at: new Date().toISOString(),
    by: actor,
    action: "xlsx_import",
    periodKey,
    rows: next.rows.length,
    success: true,
    source: "IMPORT",
    detail: `رفع شيت Excel — ${next.rows.length} موظف`,
  });
  return {
    run: loadGooglePayrollRun(periodKey) || next,
    preview: previewGoogleSync(run.rows, rows),
    conflicts: [] as GoogleFieldChange[],
    applied: true,
  };
}

export function canMutateGooglePayroll(run: GooglePayrollRun) {
  return !isGooglePayrollLocked(run.status);
}

export function assertCanForcePull(run: GooglePayrollRun) {
  if (run.status === "paid") {
    throw new Error("لا يمكن اعتماد شيت Google بعد الصرف. استخدم تسوية محاسبية.");
  }
}

export async function createPeriodGoogleSheet(params: {
  periodKey: string;
  monthLabel: string;
  year: number;
  actor: string;
  duplicateFromId?: string;
  branch?: string;
}) {
  clearPayrollSheetRemoved(params.periodKey);
  clearGooglePayrollCleared();
  const existing = loadGooglePayrollRun(params.periodKey);
  const rows = buildGoogleRowsFromEmployees(params.periodKey, existing?.rows || []);
  const seeded: GooglePayrollRun = {
    periodKey: params.periodKey,
    status: !existing || existing.status === "draft" ? "review" : existing.status,
    syncVersion: existing?.syncVersion || 1,
    syncStatus: existing?.syncStatus || "SYNCED",
    rows,
    spreadsheetId: existing?.spreadsheetId,
    spreadsheetUrl: existing?.spreadsheetUrl,
    spreadsheetTitle: existing?.spreadsheetTitle,
    branch: params.branch || existing?.branch,
    autoCreated: true,
    lastSyncedRows: existing?.lastSyncedRows,
    lastSyncedHash: existing?.lastSyncedHash,
    lastSyncAt: existing?.lastSyncAt,
    lastGoogleUpdate: existing?.lastGoogleUpdate,
    lastSystemUpdate: existing?.lastSystemUpdate,
    syncError: existing?.syncError,
    journalRef: existing?.journalRef,
    paidAt: existing?.paidAt,
  };
  guardGooglePayrollWrite(params.periodKey);
  saveGooglePayrollRun(seeded);
  publishGooglePayrollLive(rows, params.periodKey);
  applyGoogleRowsToMainPayroll(params.periodKey, rows, { source: "system", actor: params.actor });
  const title = googleSheetTitle(params.periodKey, params.monthLabel, params.year, params.branch);
  let created: { ok: true; spreadsheetId: string; spreadsheetUrl: string } | { ok: false; error: string };
  if (params.duplicateFromId) {
    created = await duplicateGooglePayrollSpreadsheet(params.duplicateFromId, title);
  } else {
    const values = [...buildGoogleHeaderRows(), ...buildGoogleDataRows(rows)];
    created = await createGooglePayrollSpreadsheet({ title, values, locale: "ar_EG" });
  }
  if (!created.ok) throw new Error(googleApiError(created));
  rememberLinkedSpreadsheet(created.spreadsheetId, {
    url: created.spreadsheetUrl,
    title,
  });
  const next: GooglePayrollRun = {
    ...(loadGooglePayrollRun(params.periodKey) || seeded),
    rows,
    status: seeded.status,
    spreadsheetId: created.spreadsheetId,
    spreadsheetUrl: created.spreadsheetUrl || googleSheetsOpenUrl(created.spreadsheetId),
    spreadsheetTitle: title,
    lastSyncAt: new Date().toISOString(),
    lastSyncedHash: runRowsHash(rows),
    lastSyncedRows: rows,
    syncStatus: "SYNCED",
    syncVersion: (seeded.syncVersion || 1) + 1,
    autoCreated: true,
    branch: params.branch || seeded.branch,
  };
  guardGooglePayrollWrite(params.periodKey);
  saveGooglePayrollRun(next);
  publishGooglePayrollLive(next.rows, params.periodKey);
  appendGooglePayrollAudit({
    id: `aud_${Date.now()}`,
    at: new Date().toISOString(),
    by: params.actor,
    action: "create_sheet",
    direction: "push",
    spreadsheetId: created.spreadsheetId,
    periodKey: params.periodKey,
    rows: next.rows.length,
    success: true,
    source: "SYSTEM",
  });
  if (params.duplicateFromId) {
    // النسخة فيها معادلات وصفوف العميل — بنقرا منها بدل ما نكتب فوقها
    await triggerGooglePayrollSync(params.periodKey, params.actor);
    return loadGooglePayrollRun(params.periodKey) || next;
  }
  return next;
}

/** لو الفترة من غير spreadsheetId نرجع آخر شيت اتربط ونسمّع عواميده */
export function attachRememberedSpreadsheet(periodKey: string): GooglePayrollRun {
  const run = ensureGooglePayrollRun(periodKey);
  if (run.spreadsheetId && !isWipedGoogleSpreadsheet(run.spreadsheetId)) return run;
  const settings = loadGooglePayrollSettings();
  const other = listGooglePayrollPeriods()
    .map((key) => loadGooglePayrollRun(key))
    .find((item) => item?.spreadsheetId && !isWipedGoogleSpreadsheet(item.spreadsheetId));
  const id = String(settings.lastSpreadsheetId || other?.spreadsheetId || "").trim();
  if (!id || isWipedGoogleSpreadsheet(id)) return run;
  const next: GooglePayrollRun = {
    ...run,
    spreadsheetId: id,
    spreadsheetUrl: settings.lastSpreadsheetUrl || other?.spreadsheetUrl || googleSheetsOpenUrl(id),
    spreadsheetTitle: settings.lastSpreadsheetTitle || other?.spreadsheetTitle,
    sheetColumns: run.sheetColumns?.length ? run.sheetColumns : other?.sheetColumns,
    employeeVisibleKeys: run.employeeVisibleKeys?.length ? run.employeeVisibleKeys : other?.employeeVisibleKeys,
    sheetTab: run.sheetTab || other?.sheetTab,
    sheetId: run.sheetId ?? other?.sheetId,
  };
  rememberLinkedSpreadsheet(id, { url: next.spreadsheetUrl, title: next.spreadsheetTitle });
  saveGooglePayrollRun(next);
  return next;
}

/**
 * كتابة الشيت كله — بس لشيت فاضي لسه متعملش.
 * الإيدج فانكشن بترفض لو فيه صفوف بيانات، فمفيش كتابة فوق شغل العميل.
 */
export async function pushGooglePayroll(periodKey: string, actor: string, force = false) {
  guardGooglePayrollWrite(periodKey);
  const run = ensureGooglePayrollRun(periodKey);
  if (!run.spreadsheetId) throw new Error("لا يوجد Google Sheet مرتبط بهذه الفترة");
  if (isWipedGoogleSpreadsheet(run.spreadsheetId)) {
    throw new Error("الشيت ده اتمسح من النظام. أنشئ شيت جديد من ملف الموظفين.");
  }
  if (!force && !canMutateGooglePayroll(run) && run.status !== "paid") {
    throw new Error("الكشف مقفول. أعد فتحه من النظام أولاً");
  }
  snapshot(run, "before-push");
  const rows = withoutRemovedPayrollRows(periodKey, run.rows);
  const repaired = stripLegacyGoogleFormulas(rows);
  const values = [...buildGoogleHeaderRows(), ...buildGoogleDataRows(repaired.rows)];
  const written = await writeGooglePayrollSpreadsheet({
    spreadsheetId: run.spreadsheetId,
    values,
    tab: GOOGLE_PAYROLL_SHEET_NAME,
    lock: isGooglePayrollLocked(run.status),
  });
  if (!written.ok) throw new Error(googleApiError(written));
  const next: GooglePayrollRun = {
    ...run,
    rows: repaired.rows,
    lastSyncAt: new Date().toISOString(),
    lastSystemUpdate: new Date().toISOString(),
    lastSyncedHash: runRowsHash(repaired.rows),
    lastSyncedRows: repaired.rows,
    syncStatus: "SYNCED",
    syncVersion: (run.syncVersion || 1) + 1,
    syncError: undefined,
  };
  saveGooglePayrollRun(next);
  appendPayrollSyncLog({
    at: new Date().toISOString(),
    periodKey,
    source: "system",
    action: "push",
    newVersion: next.syncVersion,
    detail: `رفع ${next.rows.length} صف إلى Google`,
  });
  appendGooglePayrollAudit({
    id: `aud_${Date.now()}`,
    at: new Date().toISOString(),
    by: actor,
    action: force ? "force_push" : "push",
    direction: "push",
    spreadsheetId: run.spreadsheetId,
    periodKey,
    rows: run.rows.length,
    success: true,
    source: "SYSTEM",
  });
  return next;
}

type GoogleSheetTab = GoogleSheetValues["sheets"][number];

function extractMainSheet(payload: { sheets: GoogleSheetTab[] }, run?: Pick<GooglePayrollRun, "sheetId" | "sheetTab">) {
  const sheets = payload.sheets || [];
  if (run?.sheetId != null) {
    const byId = sheets.find((s) => s.sheetId === run.sheetId);
    if (byId) return byId;
  }
  const title = run?.sheetTab || GOOGLE_PAYROLL_SHEET_NAME;
  return sheets.find((s) => s.title === title) || sheets.find((s) => s.title === GOOGLE_PAYROLL_SHEET_NAME) || sheets[0];
}

export function googleSheetTarget(run: GooglePayrollRun): GoogleSheetTarget {
  return { spreadsheetId: run.spreadsheetId || "", tab: run.sheetTab || GOOGLE_PAYROLL_SHEET_NAME, sheetId: run.sheetId };
}

function readRunSheet(run: GooglePayrollRun) {
  const tab = run.sheetTab || GOOGLE_PAYROLL_SHEET_NAME;
  const id = run.spreadsheetId || "";
  return run.sheetId != null ? readGooglePayrollSpreadsheet(id, tab, run.sheetId) : readGooglePayrollSpreadsheet(id, tab);
}

function rowIsPurged(row: GooglePayrollRow) {
  return isEmployeePurged(row.employeeId, row.id, row.code);
}

/** صف كان أحمر في آخر قراءة واتمسح من الشيت خالص — ده تأكيد الحذف النهائي */
export function redRowsDeletedFromSheet(previousRed: GoogleRedRow[], sheetRows: GooglePayrollRow[]): GoogleRedRow[] {
  return previousRed.filter(
    (red) =>
      (red.employeeId || red.code) &&
      !sheetRows.some(
        (row) =>
          (red.employeeId && (row.employeeId === red.employeeId || row.id === red.employeeId)) ||
          (red.code && payrollCodesMatch(row.code, red.code)),
      ),
  );
}

/** صفوف الشيت اللي لسه مالهاش employee_id: نربطها بموظف (أو نعمله) ونكتب الكود المخفي في الشيت */
function linkNewSheetRows(rows: GooglePayrollRow[], previous: GooglePayrollRow[]) {
  const identity: Array<{ row: number; code?: string; name?: string; employeeId: string; payrollRowId?: string }> = [];
  const unlinked = rows.filter((row) => !row.sheetLinked);
  if (!unlinked.length) return { rows, identity };
  const employees = ensureEmployeesFromPayrollRows(unlinked, { fromLiveSheet: true });
  const linked = new Map<GooglePayrollRow, GooglePayrollRow>();
  unlinked.forEach((row, index) => {
    const emp = employees[index];
    if (!emp || isEmployeePurged(emp.id)) return;
    const prev = previous.find((p) => p.employeeId === emp.id);
    const payrollRowId = prev?.payrollRowId || row.payrollRowId || newPayrollRowId();
    linked.set(row, { ...row, id: emp.id, employeeId: emp.id, payrollRowId, sheetLinked: true });
    if (row.sheetRow) identity.push({ row: row.sheetRow, code: row.code, name: row.name, employeeId: emp.id, payrollRowId });
  });
  return {
    rows: rows.flatMap((row) => (row.sheetLinked ? [row] : linked.has(row) ? [linked.get(row)!] : [])),
    identity,
  };
}

function stampSheetRows(previous: GooglePayrollRow[], rows: GooglePayrollRow[], actor: string) {
  return rows.map((row) => {
    const prev = previous.find((item) => sameGooglePayrollRow(item, row));
    if (prev && sheetRowKey({ ...prev, code: row.code }) === sheetRowKey(row)) {
      return { ...row, rowVersion: prev.rowVersion, updatedAtMs: prev.updatedAtMs, updatedBy: prev.updatedBy, source: prev.source };
    }
    return {
      ...row,
      rowVersion: payrollRowVersion(prev) + 1,
      updatedAtMs: Date.now(),
      updatedBy: actor,
      source: "google_sheet" as const,
    };
  });
}

function sheetLayoutKey(run: Pick<GooglePayrollRun, "sheetColumns" | "redRows">) {
  return payrollRowContentKey({ columns: run.sheetColumns || [], red: run.redRows || [] });
}

export async function pullGooglePayroll(periodKey: string, actor: string, options?: {
  apply?: boolean;
  force?: boolean;
  preferGoogle?: boolean;
  pushCleaned?: boolean;
  choices?: Record<string, "system" | "google" | "ignore">;
}): Promise<GoogleSyncResult> {
  const run = ensureGooglePayrollRun(periodKey);
  if (!run.spreadsheetId) throw new Error("لا يوجد Google Sheet مرتبط بهذه الفترة");
  if (isWipedGoogleSpreadsheet(run.spreadsheetId)) {
    throw new Error("الشيت ده اتمسح من النظام. أنشئ شيت جديد من ملف الموظفين.");
  }
  if (run.status === "paid" && !options?.force) {
    throw new Error("لا يمكن اعتماد شيت Google بعد الصرف. استخدم تسوية محاسبية.");
  }
  if (options?.force) assertCanForcePull(run);
  const remote = await readRunSheet(run);
  if (!remote.ok) throw new Error(googleApiError(remote));
  const sheet = extractMainSheet(remote, run);
  if (!sheet) throw new Error("ورقة المرتبات غير موجودة في الملف");
  const netHeader = run.netHeader || GOOGLE_NET_HEADER_DEFAULT;
  const parsedGrid = parseGoogleGrid({
    headers: sheet.headers,
    keyRow: sheet.keyRow,
    rows: sheet.rows,
    periodKey,
    headerBg: sheet.headerBg,
    rowBg: sheet.rowBg,
    netHeader,
  });
  if (parsedGrid.missingRequiredColumns.length) {
    throw new Error(`عمود أساسي مش موجود في شيت Google: ${parsedGrid.missingRequiredColumns.join(", ")}`);
  }
  const redRows: GoogleRedRow[] = parsedGrid.rows
    .filter((row) => row.isRed)
    .map((row) => ({ employeeId: row.sheetLinked ? row.employeeId : "", code: row.code, name: row.name, sheetRow: row.sheetRow || 0 }));
  const goneRedRows = options?.apply && parsedGrid.rows.length ? redRowsDeletedFromSheet(run.redRows || [], parsedGrid.rows) : [];
  if (goneRedRows.length) {
    const { purgeEmployeesLocally } = await import("@/lib/hrEmployeePurge");
    purgeEmployeesLocally(goneRedRows.map((row) => ({ employeeId: row.employeeId || undefined, code: row.code, name: row.name })));
  }
  const liveParsed = parsedGrid.rows.filter((row) => !row.isRed);
  const liveIds = liveParsed.flatMap((row) => [row.employeeId, row.id, row.code]);
  unmarkEmployeesPurged(liveIds);
  unmarkTombstoneIds("erp_employees_v1", liveIds.filter((id): id is string => Boolean(id)));
  const keptParsed = withoutRemovedPayrollRows(periodKey, liveParsed.filter((row) => !rowIsPurged(row)));
  const sheetColumns = parsedGrid.columns;
  const employeeVisibleKeys = sheetColumns.filter((col) => col.isYellow && !col.identity).map((col) => col.key);
  const preview = previewGoogleSync(run.rows, keptParsed);
  preview.missingRequiredColumns = parsedGrid.missingRequiredColumns;
  preview.formulaErrors = [...preview.formulaErrors, ...parsedGrid.formulaErrors];
  if (!options?.apply) {
    return { run, preview, conflicts: [], applied: false };
  }
  const layout = {
    sheetColumns,
    employeeVisibleKeys,
    redRows,
    sheetId: sheet.sheetId ?? run.sheetId,
    sheetTab: sheet.title || run.sheetTab,
    netHeader,
  };
  const layoutChanged =
    sheetLayoutKey(run) !== sheetLayoutKey(layout) || run.sheetId !== layout.sheetId || run.sheetTab !== layout.sheetTab;

  // قراءة فاضية (أو كل الصفوف حمرا) ما تمسحش الكشف — بنحدّث الأعمدة بس
  if (!keptParsed.length && run.rows.length) {
    const touched: GooglePayrollRun = { ...run, ...layout, lastGoogleUpdate: remote.modifiedTime, syncStatus: "SYNCED", syncError: undefined };
    saveGooglePayrollRun(touched);
    return { run: touched, preview, conflicts: [], applied: true };
  }

  const lastSynced = run.lastSyncedRows || [];
  const { rows: linkedRows, identity } = linkNewSheetRows(keptParsed, run.rows);
  const stillInSheet = [...linkedRows, ...parsedGrid.rows.filter((row) => row.isRed)];
  const deletedRows = confirmedGoogleDeletes(lastSynced, stillInSheet, parsedGrid.rows.length > 0);
  if (deletedRows.length) markPayrollRowsRemoved(periodKey, deletedRows.flatMap(tombstoneIdsForRow));
  const sheetRows = stampSheetRows(run.rows, withRecomputed(linkedRows, periodKey), actor);
  const latest = loadGooglePayrollRun(periodKey);
  // موظف لسه متضاف من السيستم وصفه في الطريق للشيت
  const protectedRows = (latest?.rows || []).filter((row) => {
    const freshSystem = row.source === "system" && Number(row.updatedAtMs || 0) > Date.now() - 60000;
    return freshSystem && !rowIsPurged(row) && !sheetRows.some((item) => sameGooglePayrollRow(item, row));
  });
  const finalRows = uniqueRowsByPayrollIdentity([...sheetRows, ...protectedRows]);
  const nextHash = sheetRowsHash(finalRows);
  if (!deletedRows.length && !identity.length && !layoutChanged && nextHash === run.lastSyncedHash) {
    await commitGoogleRowsToEmployees(periodKey, finalRows, { source: "google_sheet", actor });
    importLiveSheetEmployees(liveParsed);
    if (remote.modifiedTime && remote.modifiedTime !== run.lastGoogleUpdate) {
      const touched: GooglePayrollRun = { ...run, lastGoogleUpdate: remote.modifiedTime, syncStatus: "SYNCED", syncError: undefined };
      saveGooglePayrollRun(touched);
      scheduleGoogleSystemWrite(periodKey);
      return { run: touched, preview, conflicts: [], applied: true };
    }
    return { run, preview, conflicts: [], applied: true };
  }
  snapshot(run, "before-pull");
  const next: GooglePayrollRun = {
    ...run,
    ...layout,
    rows: finalRows,
    lastSyncAt: new Date().toISOString(),
    lastGoogleUpdate: remote.modifiedTime,
    lastSyncedHash: nextHash,
    lastSyncedRows: finalRows,
    syncStatus: preview.formulaErrors.length ? "FAILED" : "SYNCED",
    syncVersion: (run.syncVersion || 1) + 1,
    spreadsheetUrl: remote.spreadsheetUrl || run.spreadsheetUrl,
    syncError: undefined,
  };
  saveGooglePayrollRun(next);
  alignGooglePayrollCodesFromEmployees(periodKey);
  const aligned = loadGooglePayrollRun(periodKey) || next;
  publishGooglePayrollLive(aligned.rows, periodKey);
  await commitGoogleRowsToEmployees(periodKey, aligned.rows, { deleted: deletedRows, source: "google_sheet", actor });
  importLiveSheetEmployees(liveParsed);
  if (identity.length && canWriteGoogleFromThisDevice()) {
    try {
      const written = await writeGoogleSheetCells(googleSheetTarget(next), { identity });
      if (!written.ok) throw new Error(googleApiError(written));
    } catch (error) {
      recordGoogleSyncError(periodKey, error instanceof Error ? `تعذر ربط صفوف جديدة في الشيت: ${error.message}` : "تعذر ربط صفوف جديدة في الشيت");
    }
  }
  appendPayrollSyncLog({
    at: new Date().toISOString(),
    periodKey,
    source: "google_sheet",
    action: "pull",
    newVersion: next.syncVersion,
    detail: `سحب ${next.rows.length} صف من الشيت${redRows.length ? ` — ${redRows.length} صف أحمر` : ""}${goneRedRows.length ? ` — حذف نهائي ${goneRedRows.length} موظف اتمسح صفهم الأحمر` : ""}${identity.length ? ` — ربط ${identity.length} صف جديد` : ""}`,
  });
  appendGooglePayrollAudit({
    id: `aud_${Date.now()}`,
    at: new Date().toISOString(),
    by: actor,
    action: options.force ? "force_pull" : "pull",
    direction: "pull",
    spreadsheetId: run.spreadsheetId,
    periodKey,
    rows: next.rows.length,
    cellsChanged: preview.changes.length,
    success: next.syncStatus === "SYNCED",
    source: "GOOGLE_SHEETS",
  });
  scheduleGoogleSystemWrite(periodKey);
  return { run: loadGooglePayrollRun(periodKey) || next, preview, conflicts: [], applied: true };
}

function sheetRowKey(row: GooglePayrollRow) {
  const sorted = (value?: Record<string, string>) =>
    Object.keys(value || {})
      .sort()
      .map((key) => `${key}=${String(value?.[key] ?? "").trim()}`)
      .join("|");
  return `${row.employeeId}:${row.payrollRowId}:${row.sheetRow || ""}:${sorted(row.computed)}:${sorted(row.formulas)}:${rowContentHash(row)}`;
}

/** بصمة الكشف كله — تشمل كل أعمدة العميل (مش الأعمدة المعروفة بس) */
function sheetRowsHash(rows: GooglePayrollRow[]) {
  return rows.map(sheetRowKey).sort().join(";;");
}

export async function twoWayGooglePayroll(periodKey: string, actor: string): Promise<GoogleSyncResult> {
  const pulled = await pullGooglePayroll(periodKey, actor, { apply: true });
  return { ...pulled, run: loadGooglePayrollRun(periodKey) || pulled.run };
}

export function googleSheetNeedsSync(run: GooglePayrollRun, googleModifiedTime?: string) {
  if (!run.lastSyncAt || !googleModifiedTime) return false;
  return new Date(googleModifiedTime).getTime() > new Date(run.lastSyncAt).getTime() + 1500;
}

export function cannotApproveWithFormulaErrors(rows: GooglePayrollRow[]) {
  return rows.some((row) => Object.values(row.computed || {}).some((value) => isFormulaError(String(value))));
}

export function paymentPushValues(run: GooglePayrollRun) {
  return run.rows.map((row, index) => {
    const paid = n(row.paidAmount);
    const net = n(row.net);
    const remaining = Math.max(0, net - paid);
    const status = paid <= 0 ? "غير مصروف" : remaining > 0 ? "مصروف جزئياً" : "Paid";
    return {
      row1: GOOGLE_DATA_START_ROW + index,
      employeeId: row.employeeId,
      status,
      paid,
      remaining,
    };
  });
}

export function directionLabel(dir: GoogleSyncDirection) {
  if (dir === "push") return "رفع إلى Google";
  if (dir === "pull") return "سحب من Google";
  return "مزامنة اتجاهين";
}

export function emptyPreview(): GoogleSyncPreview {
  return previewGoogleSync([], []);
}

export const GOOGLE_LIVE_POLL_MS = 15_000;
const GOOGLE_AUTH_PAUSE_MS = 10 * 60_000;
let googleAuthPausedUntil = 0;

function pauseGoogleLiveOnAuthError(message: string) {
  if (!isGoogleAuthError(message)) return false;
  googleAuthPausedUntil = Date.now() + GOOGLE_AUTH_PAUSE_MS;
  try {
    const settings = loadGooglePayrollSettings();
    if (settings.connected) saveGooglePayrollSettings({ ...settings, connected: false });
  } catch {
    /* الإعدادات ما توقفش التسميع */
  }
  return true;
}

export function googleLiveAuthPaused(): boolean {
  return Date.now() < googleAuthPausedUntil;
}

export function clearGoogleLiveAuthPause() {
  googleAuthPausedUntil = 0;
}

export type GooglePayrollLiveEvent = {
  periodKey: string;
  run?: GooglePayrollRun;
  preview?: GoogleSyncPreview;
  error?: string;
};

let googleLiveSyncInstalled = false;
const googleLiveInflight = new Set<string>();
const googleLiveSeenModified = new Map<string, string>();
const googleLiveListeners = new Set<(event: GooglePayrollLiveEvent) => void>();
let googleLiveFocusPeriod = "";
let googleLiveRotation = 0;

export function subscribeGooglePayrollLive(listener: (event: GooglePayrollLiveEvent) => void) {
  googleLiveListeners.add(listener);
  return () => googleLiveListeners.delete(listener);
}

function emitGooglePayrollLive(event: GooglePayrollLiveEvent) {
  for (const listener of googleLiveListeners) {
    try {
      listener(event);
    } catch {
      /* مستمع واحد ما يوقفش الباقي */
    }
  }
}

/** الفترة المفتوحة على الشاشة — تتسمع كل tick قبل باقي الفترات */
export function setGooglePayrollFocusPeriod(periodKey: string) {
  googleLiveFocusPeriod = periodKey || "";
}

export function getGooglePayrollFocusPeriod(): string {
  return googleLiveFocusPeriod || "";
}

function liveCandidatePeriods(): string[] {
  const syncable = (key: string) => {
    const run = key ? loadGooglePayrollRun(key) : null;
    return Boolean(run?.spreadsheetId) && run?.status !== "paid";
  };
  const primary = [googleLiveFocusPeriod, currentPeriodKey()].filter((key) => key && syncable(key));
  const rest = listGooglePayrollPeriods().filter((key) => !primary.includes(key) && syncable(key));
  const out = [...new Set(primary)];
  if (rest.length) {
    googleLiveRotation = (googleLiveRotation + 1) % rest.length;
    out.push(rest[googleLiveRotation]);
  }
  return out;
}

function recordGoogleSyncError(periodKey: string, message: string) {
  const run = loadGooglePayrollRun(periodKey);
  if (!run) return;
  if (run.syncStatus === "FAILED" && run.syncError === message) return;
  saveGooglePayrollRun({ ...run, syncStatus: "FAILED", syncError: message });
  emitGooglePayrollLive({ periodKey, error: message });
}

/**
 * تسميع فترة واحدة: فحص رخيص لوقت تعديل الشيت من Drive،
 * والقراءة الكاملة من Sheets تحصل بس لما الشيت يكون اتغير فعلاً.
 */
export async function syncGooglePayrollPeriod(
  periodKey: string,
  actor = "google-live",
  options?: { force?: boolean },
) {
  const run = loadGooglePayrollRun(periodKey);
  if (!run?.spreadsheetId || run.status === "paid") return;
  if (isWipedGoogleSpreadsheet(run.spreadsheetId)) return;
  if (!options?.force && googleLiveAuthPaused()) return;
  if (!options?.force && isGooglePayrollWriteGuarded(periodKey)) return;
  if (googleLiveInflight.has(periodKey)) return;
  googleLiveInflight.add(periodKey);
  try {
    const meta = await googleSheetModifiedTime(run.spreadsheetId);
    if (!meta.ok && isGoogleAuthError(googleApiError(meta))) {
      pauseGoogleLiveOnAuthError(googleApiError(meta));
      throw new Error(googleApiError(meta));
    }
    // لو الفحص الرخيص مش متاح (نسخة backend قديمة) نكمل بالقراءة الكاملة بدل ما التسميع يقف
    const modified = meta.ok ? String(meta.modifiedTime || "") : "";
    const seen = googleLiveSeenModified.get(periodKey) || run.lastGoogleUpdate || "";
    const neverSynced = !run.lastSyncedHash;
    if (!options?.force && !neverSynced && modified && seen && modified === seen) {
      if (run.syncError) saveGooglePayrollRun({ ...run, syncStatus: "SYNCED", syncError: undefined });
      return;
    }
    const result = await pullGooglePayroll(periodKey, actor, { apply: true });
    googleLiveSeenModified.set(periodKey, modified || String(result.run.lastGoogleUpdate || ""));
    emitGooglePayrollLive({ periodKey, run: result.run, preview: result.preview });
  } catch (error) {
    const message = error instanceof Error ? error.message : "تعذر تسميع شيت Google";
    pauseGoogleLiveOnAuthError(message);
    recordGoogleSyncError(periodKey, message);
  } finally {
    googleLiveInflight.delete(periodKey);
  }
}

/** تسميع فوري بعد إنشاء أو ربط أو رفع شيت */
export function triggerGooglePayrollSync(periodKey: string, actor = "google-live") {
  googleLiveSeenModified.delete(periodKey);
  return syncGooglePayrollPeriod(periodKey, actor, { force: true });
}

const SYSTEM_WRITE_DEBOUNCE_MS = 4000;
const SYSTEM_WRITE_EVERY_MS = 30_000;
const SYSTEM_VALUE_EPSILON = 0.01;
const systemWriteTimers = new Map<string, ReturnType<typeof setTimeout>>();
const systemWriteInflight = new Set<string>();

/** الكتابة في الشيت من أجهزة الإدارة اللي فاتحة صفحات الموارد البشرية بس — مش من حساب الموظف */
function canWriteGoogleFromThisDevice() {
  return googleLiveSyncInstalled;
}

export function scheduleGoogleSystemWrite(periodKey: string) {
  if (!periodKey || !canWriteGoogleFromThisDevice()) return;
  const pending = systemWriteTimers.get(periodKey);
  if (pending) clearTimeout(pending);
  systemWriteTimers.set(
    periodKey,
    setTimeout(() => {
      systemWriteTimers.delete(periodKey);
      void writeSystemColumns(periodKey).catch((error) => {
        const message = error instanceof Error ? error.message : "تعذر تحديث عواميد السيستم في الشيت";
        const run = loadGooglePayrollRun(periodKey);
        if (!run) return;
        saveGooglePayrollRun({ ...run, syncError: message, syncStatus: run.syncStatus === "FAILED" ? "FAILED" : "SYNCED" });
      });
    }, SYSTEM_WRITE_DEBOUNCE_MS),
  );
}

/** خانات السلف و KPI اللي قيمتها في الشيت مختلفة عن حساب السيستم */
export function pendingSystemCells(run: GooglePayrollRun) {
  const rows = run.rows.filter((row) => row.sheetLinked && row.sheetRow);
  const cells: Array<{ employeeId: string; key: "sys_advances" | "sys_kpi"; value: number }> = [];
  for (const value of systemColumnValues(run.periodKey, rows)) {
    const row = rows.find((item) => item.employeeId === value.employeeId);
    for (const key of ["sys_advances", "sys_kpi"] as const) {
      const current = String(row?.computed?.[key] ?? "").trim();
      if (current && Math.abs(n(current) - value[key]) < SYSTEM_VALUE_EPSILON) continue;
      cells.push({ employeeId: value.employeeId, key, value: value[key] });
    }
  }
  return cells;
}

/**
 * بيكتب عواميد السيستم التلاتة بس (سلف، KPI، والصافي النهائي كمعادلة).
 * أي عمود تاني في الشيت ملك العميل والإيدج فانكشن بترفض الكتابة فيه.
 */
export async function writeSystemColumns(periodKey: string) {
  const run = loadGooglePayrollRun(periodKey);
  if (!run?.spreadsheetId || run.status === "paid" || isWipedGoogleSpreadsheet(run.spreadsheetId)) return { written: 0 };
  if (!run.sheetColumns?.length || systemWriteInflight.has(periodKey)) return { written: 0 };
  const sheetRows = run.rows.filter((row) => row.sheetLinked && row.sheetRow);
  if (!sheetRows.length) return { written: 0 };
  const cells = pendingSystemCells(run);
  const hasColumns = GOOGLE_SYSTEM_COLUMNS.every((col) => run.sheetColumns?.some((item) => item.key === col.key));
  const finalMissing = sheetRows.some((row) => !row.formulas?.sys_final_net);
  if (!cells.length && hasColumns && !finalMissing) return { written: 0 };
  systemWriteInflight.add(periodKey);
  try {
    const result = await writeGoogleSheetCells(googleSheetTarget(run), {
      ensureColumns: GOOGLE_SYSTEM_COLUMNS.map((col) => ({ key: col.key, label: col.label })),
      cells,
      netHeader: run.netHeader || GOOGLE_NET_HEADER_DEFAULT,
      refreshFinal: !hasColumns || finalMissing,
    });
    if (!result.ok) throw new Error(googleApiError(result));
    googleLiveSeenModified.delete(periodKey);
    if (result.written) {
      appendPayrollSyncLog({
        at: new Date().toISOString(),
        periodKey,
        source: "system",
        action: "push",
        detail: `تحديث عواميد السيستم في الشيت — ${result.written} خانة`,
      });
    }
    return { written: result.written };
  } finally {
    systemWriteInflight.delete(periodKey);
  }
}

const linkedThisSession = new Set<string>();
const appendMissingInflight = new Map<string, Promise<{ added: number; deduped: number }>>();

function sheetIdentityKey(periodKey: string, emp: { id: string; salaryCode?: string; name?: string }) {
  return `${periodKey}:${emp.id}:${employeeSystemCode(emp)}:${String(emp.name || "").replace(/\s+/g, "")}`;
}

function employeeOnSheetRun(
  run: GooglePayrollRun,
  emp: { id: string; name: string; salaryCode?: string },
) {
  return run.rows.some(
    (row) =>
      (row.sheetLinked || linkedThisSession.has(sheetIdentityKey(run.periodKey, emp))) &&
      payrollRowMatchesEmployee(row, emp),
  );
}

function markEmployeeLinked(periodKey: string, emp: { id: string; name: string; salaryCode?: string }, sheetRow: number) {
  linkedThisSession.add(sheetIdentityKey(periodKey, emp));
  const run = loadGooglePayrollRun(periodKey);
  if (!run) return;
  const rows = run.rows.map((row) =>
    payrollRowMatchesEmployee(row, emp) ? { ...row, sheetLinked: true, sheetRow: sheetRow || row.sheetRow } : row,
  );
  saveGooglePayrollRun({ ...run, rows });
}

export function extraDuplicateSheetRows(
  rows: Array<{ sheetRow?: number; employeeId?: string; code?: string; name?: string }>,
) {
  const seen = new Set<string>();
  const extra: Array<{ sheetRow: number; employeeId?: string; code?: string; name?: string }> = [];
  for (const row of rows) {
    const sheetRow = Number(row.sheetRow || 0);
    if (!sheetRow) continue;
    const id = String(row.employeeId || "").trim();
    const code = String(row.code || "").trim().toLowerCase().replace(/\s+/g, "").replace(/^emp-?0*/i, "emp-");
    const name = String(row.name || "").replace(/\s+/g, "");
    const key = id ? `id:${id}` : code ? `code:${code}` : name ? `name:${name}` : "";
    if (!key) continue;
    if (seen.has(key)) extra.push({ ...row, sheetRow });
    else seen.add(key);
  }
  return extra;
}

/** موظف جديد من السيستم: صف تحت آخر صف في الشيت بنفس معادلات العميل */
export async function appendEmployeeToGoogleSheet(
  periodKey: string,
  emp: { id: string; name: string; position?: string; salary?: string; salaryCode?: string },
  options?: { skipSync?: boolean },
) {
  const run = loadGooglePayrollRun(periodKey);
  if (!run?.spreadsheetId || run.status === "paid" || isWipedGoogleSpreadsheet(run.spreadsheetId)) return null;
  if (isEmployeePurged(emp.id, emp.salaryCode)) return null;
  if (employeeOnSheetRun(run, emp)) return { ok: true as const, existing: true, row: 0 };
  // زر المزامنة يعيد الموظف الناقص صراحةً؛ لذلك نلغي شاهد حذف صفه
  // قبل الإضافة حتى تقبل القراءة التالية الصف الجديد بدل إخفائه محليًا.
  unmarkPayrollIdentity(periodKey, emp.id, emp.salaryCode);
  unmarkTombstoneIds("erp_employees_v1", [emp.id, emp.salaryCode || ""]);
  const code = employeeSystemCode(emp);
  const row = run.rows.find((item) => payrollRowMatchesEmployee(item, emp));
  const result = await appendGoogleSheetEmployee(googleSheetTarget(run), {
    employeeId: emp.id,
    payrollRowId: row?.payrollRowId,
    code: row?.code || code || emp.id,
    name: emp.name,
    jobTitle: emp.position,
    baseSalary: emp.salary,
  });
  if (!result.ok) throw new Error(googleApiError(result));
  markEmployeeLinked(periodKey, emp, result.row);
  if (!options?.skipSync) await triggerGooglePayrollSync(periodKey, "hr");
  return result;
}

export async function dedupeGooglePayrollSheet(periodKey: string) {
  const run = loadGooglePayrollRun(periodKey);
  if (!run?.spreadsheetId || run.status === "paid" || isWipedGoogleSpreadsheet(run.spreadsheetId)) return { deleted: 0 };
  const localExtra = extraDuplicateSheetRows(run.rows);
  const result = await dedupeGoogleSheetEmployees(googleSheetTarget(run));
  if (!result.ok) {
    const message = googleApiError(result);
    if (/unknown action/i.test(message)) return { deleted: 0 };
    throw new Error(message);
  }
  if (result.deleted || localExtra.length) {
    googleLiveSeenModified.delete(periodKey);
    await triggerGooglePayrollSync(periodKey, "hr");
  }
  return { deleted: result.deleted || 0 };
}

/** يضيف صفوف الموظفين الناقصين تحت آخر صف — من غير مسح أو تعديل صفوف موجودة */
export async function appendMissingEmployeesToGoogleSheet(periodKey: string) {
  const pending = appendMissingInflight.get(periodKey);
  if (pending) return pending;
  const job = (async () => {
    const run = loadGooglePayrollRun(periodKey);
    if (!run?.spreadsheetId || run.status === "paid" || isWipedGoogleSpreadsheet(run.spreadsheetId)) {
      return { added: 0, deduped: 0 };
    }
    const deduped = await dedupeGooglePayrollSheet(periodKey);
    const latest = loadGooglePayrollRun(periodKey) || run;
    const employees = loadEmployees([]).filter(
      (emp) => !emp.isDemo && !isPayrollDemoId(emp.id) && !isEmployeePurged(emp.id, emp.salaryCode),
    );
    let added = 0;
    for (const emp of employees) {
      if (employeeOnSheetRun(loadGooglePayrollRun(periodKey) || latest, emp)) continue;
      try {
        const result = await appendEmployeeToGoogleSheet(periodKey, emp, { skipSync: true });
        if (result && "existing" in result && result.existing === false) added += 1;
      } catch {
        /* صف واحد فشل ما يوقفش الباقي */
      }
    }
    if (added) await triggerGooglePayrollSync(periodKey, "hr");
    return { added, deduped: deduped.deleted };
  })().finally(() => {
    appendMissingInflight.delete(periodKey);
  });
  appendMissingInflight.set(periodKey, job);
  return job;
}

export function installGooglePayrollLiveSync() {
  if (googleLiveSyncInstalled || typeof window === "undefined") return;
  googleLiveSyncInstalled = true;
  const tick = () => {
    if (document.visibilityState !== "visible") return;
    if (googleLiveAuthPaused()) return;
    for (const periodKey of liveCandidatePeriods()) void syncGooglePayrollPeriod(periodKey);
  };
  const systemTick = () => {
    if (document.visibilityState !== "visible") return;
    if (googleLiveAuthPaused()) return;
    for (const periodKey of liveCandidatePeriods()) scheduleGoogleSystemWrite(periodKey);
  };
  tick();
  window.setInterval(tick, GOOGLE_LIVE_POLL_MS);
  window.setInterval(systemTick, SYSTEM_WRITE_EVERY_MS);
  window.addEventListener("focus", tick);
  document.addEventListener("visibilitychange", tick);
}

export { requiredGoogleColumnKeys, googlePayrollColumns };
