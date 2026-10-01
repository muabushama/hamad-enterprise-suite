import { n } from "@/lib/islamPayrollEngine";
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
import { ensureEmployeesFromPayrollRows } from "@/lib/payrollEmployeeEnsure";
import { linkPayrollRowToEmployee } from "@/lib/payrollEmployeeSync";
import { payrollCodesMatch, payrollRowMatchesEmployee } from "@/lib/payrollRowMatch";
import {
  GOOGLE_DATA_START_ROW,
  GOOGLE_PAYROLL_SHEET_NAME,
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
  applyGoogleFieldChoices,
  detectGoogleConflicts,
  isFormulaError,
  previewGoogleSync,
  runRowsHash,
  type GoogleFieldChange,
  type GoogleSyncPreview,
} from "@/lib/googlePayrollDiff";
import {
  appendGooglePayrollAudit,
  buildGoogleRowsFromEmployees,
  ensureGooglePayrollRun,
  googlePayrollTotals,
  isGooglePayrollLocked,
  listGooglePayrollPeriods,
  loadGooglePayrollRun,
  newPayrollRowId,
  publishGooglePayrollLive,
  saveGooglePayrollRun,
  saveGooglePayrollSnapshot,
  type GooglePayrollRow,
  type GooglePayrollRun,
  type GoogleSyncDirection,
} from "@/lib/googlePayrollStorage";
import {
  createGooglePayrollSpreadsheet,
  duplicateGooglePayrollSpreadsheet,
  googleSheetModifiedTime,
  googleSheetsOpenUrl,
  readGooglePayrollSpreadsheet,
  writeGooglePayrollSpreadsheet,
} from "@/lib/googlePayrollApi";
import {
  buildGoogleDataRows,
  buildGoogleHeaderRows,
  googleSheetTitle,
  parseGoogleGrid,
  parseGooglePayrollXlsx,
  stripLegacyGoogleFormulas,
} from "@/lib/googlePayrollSheet";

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

function googleWinsChoices(conflicts: GoogleFieldChange[]) {
  return Object.fromEntries(conflicts.map((c) => [`${c.employeeId}:${c.field}`, "google" as const]));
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

/** نفس الصف في الشيت — بالكود أو معرّف الموظف أو معرّف السطر */
export function sameGooglePayrollRow(a: GooglePayrollRow, b: GooglePayrollRow) {
  if (a.employeeId && b.employeeId && a.employeeId === b.employeeId) return true;
  if (a.payrollRowId && b.payrollRowId && a.payrollRowId === b.payrollRowId) return true;
  if (a.code && b.code && payrollCodesMatch(a.code, b.code)) return true;
  return false;
}

/** بعد حفظ Google Sheets: الأرقام تدخل كشف المرتبات 1 وصفحة الموظف فورًا */
export function applyGoogleRowsToMainPayroll(
  periodKey: string,
  googleRows: GooglePayrollRow[],
  options?: { replace?: boolean; deleted?: GooglePayrollRow[] },
) {
  const current = loadPayroll(periodKey);
  const used = new Set<string>();
  // الصفوف اللي اتمسحت من الشيت تتعلّم كمحذوفة، فما ترجعش من ملف الموظفين
  const deletedIds = new Set<string>();
  for (const gone of options?.deleted || []) {
    if (!gone) continue;
    if (gone.employeeId) deletedIds.add(gone.employeeId);
    if (gone.id) deletedIds.add(gone.id);
    for (const row of current) {
      if (matchMainPayrollRow(row, gone)) deletedIds.add(row.id);
    }
  }
  const next: PayrollStoredRow[] = [];
  for (const grow of googleRows) {
    if (!grow || grow.isDemo) continue;
    if (isPayrollIdentityRemoved(periodKey, grow.employeeId, grow.id, grow.payrollRowId, grow.code)) continue;
    if (deletedIds.has(grow.employeeId) || deletedIds.has(grow.id)) continue;
    const existing = current.find((row) => matchMainPayrollRow(row, grow));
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
      } as PayrollStoredRow,
      periodKey,
    );
    next.push(applyPayrollValueOverrides(merged));
  }
  const replaceRoster = googleRows.length > 0 || Boolean(options?.replace);
  if (!replaceRoster) {
    for (const row of current) {
      if (used.has(row.id) || row.isDemo || deletedIds.has(row.id) || isPayrollIdentityRemoved(periodKey, row.id, row.code)) continue;
      next.push(row);
    }
    if (deletedIds.size) markPayrollRowsRemoved(periodKey, [...deletedIds]);
  } else {
    const leftover = current
      .filter((row) => !used.has(row.id) && !row.isDemo && !next.some((kept) => kept.id === row.id))
      .flatMap((row) => [row.id, row.code]);
    markPayrollRowsRemoved(periodKey, [...deletedIds, ...leftover.filter(Boolean)]);
  }
  savePayroll(next, periodKey);
  ensureEmployeesFromPayrollRows(next);
  for (const row of next) {
    if (row.isDemo) continue;
    linkPayrollRowToEmployee(row);
  }
  return next;
}

export function linkImportedGoogleRows(parsed: GooglePayrollRow[], previous: GooglePayrollRow[]): GooglePayrollRow[] {
  const linked = ensureEmployeesFromPayrollRows(parsed);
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
      code: row.code || emp?.salaryCode || emp?.id || "",
      name: row.name || emp?.name || "",
    };
  });
}

export async function importGooglePayrollXlsx(periodKey: string, buffer: ArrayBuffer | Uint8Array, actor: string) {
  const run = ensureGooglePayrollRun(periodKey);
  if (run.status === "paid") throw new Error("لا يمكن رفع شيت بعد صرف المرتبات");
  const parsed = parseGooglePayrollXlsx(buffer, periodKey);
  if (!parsed.rows.length) throw new Error("الملف فاضي أو مفيش صفوف موظفين");
  const cleaned = stripLegacyGoogleFormulas(parsed.rows).rows;
  const rows = withRecomputed(linkImportedGoogleRows(cleaned, run.rows), periodKey);
  unmarkPayrollIdentity(
    periodKey,
    ...rows.flatMap((row) => [row.employeeId, row.id, row.payrollRowId, row.code]),
  );
  snapshot(run, "before-xlsx-import");
  const next: GooglePayrollRun = {
    ...run,
    status: run.status === "draft" ? "review" : run.status,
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
  applyGoogleRowsToMainPayroll(periodKey, next.rows, { replace: true });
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
  if (run.spreadsheetId) {
    try {
      await pushGooglePayroll(periodKey, actor, true);
    } catch {
      /* الربط اختياري — التسميع المحلي تم */
    }
  }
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
  saveGooglePayrollRun(seeded);
  publishGooglePayrollLive(rows, params.periodKey);
  applyGoogleRowsToMainPayroll(params.periodKey, rows, { replace: true });
  const title = googleSheetTitle(params.periodKey, params.monthLabel, params.year, params.branch);
  let created: { ok: true; spreadsheetId: string; spreadsheetUrl: string } | { ok: false; error: string };
  if (params.duplicateFromId) {
    created = await duplicateGooglePayrollSpreadsheet(params.duplicateFromId, title);
  } else {
    const values = [...buildGoogleHeaderRows(), ...buildGoogleDataRows(rows)];
    created = await createGooglePayrollSpreadsheet({ title, values, locale: "ar_EG" });
  }
  if (!created.ok) throw new Error(created.error);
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
    await pushGooglePayroll(params.periodKey, params.actor, true);
    return loadGooglePayrollRun(params.periodKey) || next;
  }
  return next;
}

export async function pushGooglePayroll(periodKey: string, actor: string, force = false) {
  const run = ensureGooglePayrollRun(periodKey);
  if (!run.spreadsheetId) throw new Error("لا يوجد Google Sheet مرتبط بهذه الفترة");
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
  if (!written.ok) throw new Error(written.error);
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

function extractMainSheet(payload: {
  sheets: Array<{ title: string; headers: string[]; keyRow?: string[]; rows: Array<Array<{ input: string; formula?: string; effective?: string }>> }>;
}) {
  return payload.sheets.find((s) => s.title === GOOGLE_PAYROLL_SHEET_NAME) || payload.sheets[0];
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
  if (run.status === "paid" && !options?.force) {
    throw new Error("لا يمكن اعتماد شيت Google بعد الصرف. استخدم تسوية محاسبية.");
  }
  if (options?.force) assertCanForcePull(run);
  const remote = await readGooglePayrollSpreadsheet(run.spreadsheetId, GOOGLE_PAYROLL_SHEET_NAME);
  if (!remote.ok) throw new Error(remote.error);
  const sheet = extractMainSheet(remote);
  if (!sheet) throw new Error("ورقة المرتبات غير موجودة في الملف");
  const parsedGrid = parseGoogleGrid({
    headers: sheet.headers,
    keyRow: sheet.keyRow,
    rows: sheet.rows,
    periodKey,
  });
  const cleaned = stripLegacyGoogleFormulas(parsedGrid.rows);
  const lingeringRemoved = cleaned.rows.filter((row) =>
    isPayrollIdentityRemoved(periodKey, row.employeeId, row.id, row.payrollRowId, row.code),
  );
  const keptParsed = withoutRemovedPayrollRows(periodKey, cleaned.rows);
  const parsed = { ...parsedGrid, rows: keptParsed };
  const needsFormulaRepair = cleaned.repaired;
  const preview = previewGoogleSync(run.rows, parsed.rows);
  preview.missingRequiredColumns = parsed.missingRequiredColumns;
  preview.formulaErrors = [...preview.formulaErrors, ...parsed.formulaErrors];
  const conflicts = detectGoogleConflicts(run.rows, parsed.rows, run.lastSyncedRows || []);
  preview.conflicts = conflicts;
  if (parsed.missingRequiredColumns.length) {
    throw new Error(`تم حذف عمود أساسي من Google Sheet: ${parsed.missingRequiredColumns.join(", ")}`);
  }
  if (!options?.apply) {
    return { run, preview, conflicts, applied: false };
  }
  const choices = options.choices || (options.preferGoogle !== false ? googleWinsChoices(conflicts) : undefined);
  if (conflicts.length && !options.force && !choices) {
    const next: GooglePayrollRun = { ...run, syncStatus: "CONFLICT", lastGoogleUpdate: remote.modifiedTime };
    saveGooglePayrollRun(next);
    return { run: next, preview, conflicts, applied: false };
  }
  const googleHadData = parsedGrid.rows.length > 0;
  const merged = withRecomputed(
    applyGoogleFieldChoices(
      googleHadData ? run.rows.filter((row) => keptParsed.some((g) => sameGooglePayrollRow(row, g))) : run.rows,
      keptParsed,
      choices || {},
    ),
    periodKey,
  );
  const nextRows = googleHadData
    ? merged.filter((r) => keptParsed.some((g) => sameGooglePayrollRow(r, g)))
    : run.rows;
  const deletedRows = googleHadData
    ? run.rows.filter((prev) => !nextRows.some((g) => sameGooglePayrollRow(prev, g)))
    : [];
  if (deletedRows.length) markPayrollRowsRemoved(periodKey, deletedRows.flatMap(tombstoneIdsForRow));
  const nextHash = runRowsHash(nextRows);
  const shouldWipeSheet =
    googleHadData &&
    (lingeringRemoved.length > 0 || deletedRows.length > 0 || needsFormulaRepair || preview.formulaErrors.length || options?.pushCleaned);
  if (!shouldWipeSheet && !deletedRows.length && nextHash === run.lastSyncedHash && !googleSheetNeedsSync(run, remote.modifiedTime)) {
    if (remote.modifiedTime && remote.modifiedTime !== run.lastGoogleUpdate) {
      const touched: GooglePayrollRun = {
        ...run,
        lastGoogleUpdate: remote.modifiedTime,
        syncStatus: "SYNCED",
        syncError: undefined,
      };
      saveGooglePayrollRun(touched);
      return { run: touched, preview, conflicts: [], applied: true };
    }
    return { run, preview, conflicts: [], applied: true };
  }
  snapshot(run, "before-pull");
  const next: GooglePayrollRun = {
    ...run,
    rows: nextRows,
    lastSyncAt: new Date().toISOString(),
    lastGoogleUpdate: remote.modifiedTime,
    lastSyncedHash: nextHash,
    lastSyncedRows: nextRows,
    syncStatus: preview.formulaErrors.length ? "FAILED" : "SYNCED",
    syncVersion: (run.syncVersion || 1) + 1,
    spreadsheetUrl: remote.spreadsheetUrl || run.spreadsheetUrl,
    syncError: undefined,
  };
  saveGooglePayrollRun(next);
  publishGooglePayrollLive(next.rows, periodKey);
  applyGoogleRowsToMainPayroll(periodKey, next.rows, { deleted: deletedRows, replace: googleHadData });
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
  if (shouldWipeSheet && next.status !== "paid") {
    try {
      const pushed = await pushGooglePayroll(periodKey, actor, true);
      return { run: pushed, preview: { ...preview, formulaErrors: [] }, conflicts: [], applied: true };
    } catch {
      /* التصحيح اختياري — القيم اتسمعت بالفعل */
    }
  }
  return { run: loadGooglePayrollRun(periodKey) || next, preview, conflicts: [], applied: true };
}

export async function twoWayGooglePayroll(periodKey: string, actor: string): Promise<GoogleSyncResult> {
  return pullGooglePayroll(periodKey, actor, { apply: true, preferGoogle: true, force: true, pushCleaned: true });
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

export const GOOGLE_LIVE_POLL_MS = 1000;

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
  if (googleLiveInflight.has(periodKey)) return;
  googleLiveInflight.add(periodKey);
  try {
    const meta = await googleSheetModifiedTime(run.spreadsheetId);
    // لو الفحص الرخيص مش متاح (نسخة backend قديمة) نكمل بالقراءة الكاملة بدل ما التسميع يقف
    const modified = meta.ok ? String(meta.modifiedTime || "") : "";
    const seen = googleLiveSeenModified.get(periodKey) || run.lastGoogleUpdate || "";
    const neverSynced = !run.lastSyncedHash;
    if (!options?.force && !neverSynced && modified && seen && modified === seen) {
      if (run.syncError) saveGooglePayrollRun({ ...run, syncStatus: "SYNCED", syncError: undefined });
      return;
    }
    const result = await pullGooglePayroll(periodKey, actor, { apply: true, preferGoogle: true, force: true });
    googleLiveSeenModified.set(periodKey, modified || String(result.run.lastGoogleUpdate || ""));
    emitGooglePayrollLive({ periodKey, run: result.run, preview: result.preview });
  } catch (error) {
    recordGoogleSyncError(periodKey, error instanceof Error ? error.message : "تعذر تسميع شيت Google");
  } finally {
    googleLiveInflight.delete(periodKey);
  }
}

/** تسميع فوري بعد إنشاء أو ربط أو رفع شيت */
export function triggerGooglePayrollSync(periodKey: string, actor = "google-live") {
  googleLiveSeenModified.delete(periodKey);
  return syncGooglePayrollPeriod(periodKey, actor, { force: true });
}

export function installGooglePayrollLiveSync() {
  if (googleLiveSyncInstalled || typeof window === "undefined") return;
  googleLiveSyncInstalled = true;
  const tick = () => {
    if (document.visibilityState !== "visible") return;
    for (const periodKey of liveCandidatePeriods()) void syncGooglePayrollPeriod(periodKey);
  };
  tick();
  window.setInterval(tick, GOOGLE_LIVE_POLL_MS);
  window.addEventListener("focus", tick);
  document.addEventListener("visibilitychange", tick);
}

export { requiredGoogleColumnKeys, googlePayrollColumns };
