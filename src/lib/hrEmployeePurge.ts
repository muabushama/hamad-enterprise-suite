import { addTombstoneIds } from "@/lib/cloudSyncMerge";
import { flushCloudSyncNow } from "@/lib/cloudSync";
import { loadEmployees, saveEmployees, type StoredEmployee } from "@/lib/employeesStorage";
import { markEmployeesPurged } from "@/lib/hrPurgedEmployees";
import { currentPeriodKey } from "@/lib/payrollStorage";
import { removeEmployeePayrollRow } from "@/lib/payrollEmployeeSync";
import { employeeMatchesPayrollCode, payrollCodesMatch } from "@/lib/payrollRowMatch";
import { loadEmployeeDebts, saveEmployeeDebts } from "@/lib/payrollIslamStorage";
import { loadAdvanceRequests, saveAdvanceRequests } from "@/lib/payrollAdvances";
import { loadAttendance, saveAttendance } from "@/lib/attendanceStorage";
import { loadLeaves, saveLeaves } from "@/lib/leavesStorage";
import { loadHrTasks, saveHrTasks } from "@/lib/hrTasksStorage";
import { loadKpiReviews, saveKpiReviews } from "@/lib/hrKpiStorage";
import { loadPerformanceAdjustments, savePerformanceAdjustments } from "@/lib/performanceAdjustmentsStorage";
import { removePortalLogin } from "@/lib/portalLogins";
import { deleteGoogleSheetRows, googleApiError } from "@/lib/googlePayrollApi";
import {
  listGooglePayrollPeriods,
  loadGooglePayrollRun,
  publishGooglePayrollLive,
  saveGooglePayrollRun,
  type GooglePayrollRow,
} from "@/lib/googlePayrollStorage";
import { googleSheetTarget, triggerGooglePayrollSync } from "@/lib/googlePayrollSync";

export type PurgeTarget = { employeeId?: string; code?: string; name?: string };

type ResolvedPurge = { id: string; keys: string[]; employee?: StoredEmployee };

function resolveTargets(targets: PurgeTarget[], employees: StoredEmployee[]): ResolvedPurge[] {
  const out: ResolvedPurge[] = [];
  for (const target of targets) {
    const employee =
      employees.find((emp) => target.employeeId && emp.id === target.employeeId) ||
      employees.find((emp) => target.code && employeeMatchesPayrollCode(emp, target.code));
    const id = employee?.id || target.employeeId || target.code || "";
    if (!id || out.some((item) => item.id === id)) continue;
    const keys = [...new Set([id, employee?.salaryCode, target.employeeId, target.code].map((v) => String(v || "").trim()).filter(Boolean))];
    out.push({ id, keys, employee });
  }
  return out;
}

function payrollPeriods(): string[] {
  const periods = new Set<string>([currentPeriodKey(), ...listGooglePayrollPeriods()]);
  try {
    const runs = JSON.parse(localStorage.getItem("erp_payroll_runs_v1") || "{}") as Record<string, unknown>;
    for (const key of Object.keys(runs || {})) periods.add(key);
  } catch {
    /* كشوف تالفة ما توقفش الحذف */
  }
  return [...periods].filter((key) => /^\d{4}-\d{2}$/.test(key));
}

function rowBelongs(row: Pick<GooglePayrollRow, "employeeId" | "id" | "code">, purge: ResolvedPurge[]) {
  return purge.some(
    (item) =>
      item.keys.includes(row.employeeId) ||
      item.keys.includes(row.id) ||
      item.keys.some((key) => payrollCodesMatch(row.code, key)),
  );
}

/**
 * حذف نهائي من كل بيانات الموارد البشرية — الموظف ما يرجعش من السحابة ولا من الشيت.
 * القائمة السودا بتتكتب الأول عشان أي قراءة في النص تشيله.
 */
export function purgeEmployeesLocally(targets: PurgeTarget[]): string[] {
  const employees = loadEmployees([]);
  const purge = resolveTargets(targets, employees);
  if (!purge.length) return [];
  const ids = new Set(purge.map((item) => item.id));
  const allKeys = [...new Set(purge.flatMap((item) => item.keys))];
  markEmployeesPurged(allKeys);
  addTombstoneIds("erp_employees_v1", allKeys);
  saveEmployees(employees.filter((emp) => !ids.has(emp.id)));

  for (const item of purge) {
    const emp = { id: item.id, name: item.employee?.name || "", salaryCode: item.employee?.salaryCode };
    for (const periodKey of payrollPeriods()) removeEmployeePayrollRow(emp, periodKey);
    removePortalLogin(item.id);
  }
  addTombstoneIds("erp_portal_logins_v1", [...ids]);

  for (const periodKey of listGooglePayrollPeriods()) {
    const run = loadGooglePayrollRun(periodKey);
    if (!run) continue;
    const rows = run.rows.filter((row) => !rowBelongs(row, purge));
    const lastSyncedRows = run.lastSyncedRows?.filter((row) => !rowBelongs(row, purge));
    if (rows.length === run.rows.length && lastSyncedRows?.length === run.lastSyncedRows?.length) continue;
    saveGooglePayrollRun({ ...run, rows, lastSyncedRows });
    publishGooglePayrollLive(rows, periodKey);
  }

  const owned = (employeeId?: string) => Boolean(employeeId && ids.has(employeeId));
  const dropRecords = <T extends { employeeId?: string; id?: string | number }>(
    storageKey: string,
    list: T[],
    save: (rows: T[]) => void,
  ) => {
    const gone = list.filter((row) => owned(row.employeeId));
    if (!gone.length) return;
    save(list.filter((row) => !owned(row.employeeId)));
    addTombstoneIds(storageKey, gone.map((row) => String(row.id ?? "")).filter(Boolean));
  };
  dropRecords("erp_attendance_v2", loadAttendance([]), saveAttendance);
  dropRecords("erp_leaves_v1", loadLeaves(), saveLeaves);
  dropRecords("erp_performance_adjustments_v1", loadPerformanceAdjustments(), savePerformanceAdjustments);
  dropRecords("erp_payroll_debts_v1", loadEmployeeDebts(), saveEmployeeDebts);
  dropRecords("erp_payroll_advance_requests_v1", loadAdvanceRequests(), saveAdvanceRequests);

  const reviews = loadKpiReviews();
  if (reviews.some((review) => owned(review.employeeId))) saveKpiReviews(reviews.filter((review) => !owned(review.employeeId)));

  const tasks = loadHrTasks([]);
  const removedTasks: string[] = [];
  const nextTasks = tasks.flatMap((task) => {
    const assignees = task.assigneeIds?.length ? task.assigneeIds : [task.assigneeId];
    if (!assignees.some(owned)) return [task];
    const keep = assignees.filter((id) => !owned(id));
    if (!keep.length) {
      removedTasks.push(task.id);
      return [];
    }
    const names = (task.assigneeNames || []).filter((_, index) => !owned(assignees[index]));
    return [{ ...task, assigneeIds: keep, assigneeNames: names, assigneeId: keep[0], assigneeName: names[0] || task.assigneeName }];
  });
  if (nextTasks.length !== tasks.length || removedTasks.length || nextTasks.some((task, index) => task !== tasks[index])) {
    saveHrTasks(nextTasks);
    addTombstoneIds("erp_hr_tasks_v1", removedTasks);
  }
  return [...ids];
}

/** زرار «حذف نهائي» في رفع شيت المرتبات: يشيل موظفين الصفوف الحمرا من السيستم ومن الشيت */
export async function purgeRedSheetRows(periodKey: string) {
  const run = loadGooglePayrollRun(periodKey);
  const red = run?.redRows || [];
  if (!run?.spreadsheetId || !red.length) return { purged: [] as string[], deleted: [] as string[], skipped: [] as string[] };
  const purged = purgeEmployeesLocally(red);
  const result = await deleteGoogleSheetRows(
    googleSheetTarget(run),
    red.filter((row) => row.sheetRow > 0).map((row) => ({ row: row.sheetRow, employeeId: row.employeeId, code: row.code })),
  );
  const latest = loadGooglePayrollRun(periodKey) || run;
  if (result.ok) {
    const done = new Set(result.deleted);
    saveGooglePayrollRun({ ...latest, redRows: (latest.redRows || []).filter((row) => !done.has(row.employeeId || row.code)) });
  }
  try {
    await flushCloudSyncNow();
  } catch {
    /* الرفع للسحابة هيتعاد تلقائي */
  }
  await triggerGooglePayrollSync(periodKey, "hr-purge");
  if (!result.ok) throw new Error(`اتحذف الموظفين من السيستم، بس تعذر مسح الصفوف من الشيت: ${googleApiError(result)}`);
  return { purged, deleted: result.deleted, skipped: result.skipped };
}
