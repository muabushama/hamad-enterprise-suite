import { DEFAULT_EMPLOYEES, loadEmployees, type StoredEmployee } from "@/lib/employeesStorage";
import { DEFAULT_DEPARTMENTS, getDepartmentPath, loadDepartments } from "@/lib/departmentsStorage";
import { attendanceSummaryForPeriod, workingDaysInMonth } from "@/lib/payrollAttendance";
import { loadHrTasks, taskVisibleToEmployee, type HrTaskRow } from "@/lib/hrTasksStorage";
import { loadPerformanceAdjustments, summarizeByEmployee } from "@/lib/performanceAdjustmentsStorage";
import { currentPeriodKey, loadPayroll } from "@/lib/payrollStorage";
import { isPayrollDemoId } from "@/lib/payrollDemoData";
import { collectAxisEvents, type KpiEvent } from "@/lib/hrKpiEvents";
import { deductionFromCut, findKpiReview, percentFromCut, type KpiReview } from "@/lib/hrKpiStorage";
import { n as parseNum } from "@/lib/islamPayrollEngine";

export type { KpiEvent } from "@/lib/hrKpiEvents";
import {
  DEFAULT_KPI_POLICY,
  KPI_AXIS_KEYS,
  absenceDeductionFromTotal,
  finalKpiScore,
  kpiGrade,
  latePermissionDeductionFromTotal,
  loadKpiSettings,
  otherKpiDeductionsFromPool,
  type KpiAxisKey,
  type KpiGrade,
  type KpiSettings,
} from "@/lib/hrKpiSettings";

export type KpiAxisResult = {
  key: KpiAxisKey;
  /** الدرجة من 100 — undefined يعني لا توجد بيانات لهذا المحور */
  score?: number;
  /** الوزن الثابت للمحور */
  weight: number;
  /** تفاصيل الخصومات المطبّقة */
  details: { label: string; value: string; deducted?: number }[];
  /** أحداث يومية: ماذا حصل ومتى ولماذا الخصم أو الإضافة */
  events: KpiEvent[];
};

export type KpiTaskStats = {
  total: number;
  completed: number;
  onTime: number;
  late: number;
  open: number;
  overdue: number;
};

export type EmployeeKpiResult = {
  employeeId: string;
  employeeName: string;
  department: string;
  position: string;
  periodKey: string;
  score: number;
  grade: KpiGrade;
  axes: Record<KpiAxisKey, KpiAxisResult>;
  attendance: ReturnType<typeof attendanceSummaryForPeriod>;
  tasks: KpiTaskStats;
  penalties: number;
  penaltyDays: number;
  errorCount: number;
  baseSalary: number;
  /** خصم الغياب من إجمالي الـ KPI 100% */
  absenceDeduction: number;
  /** خصم التأخير من إجمالي الـ KPI 100% */
  latePermissionDeduction: number;
  /** خصم أخطاء العمل من إجمالي الـ KPI 100% */
  workErrorDeduction: number;
  /** خصم إنجاز المهام من إجمالي الـ KPI 100% */
  taskDeduction: number;
  permissionHours: number;
  totalDelayHours: number;
  hasManualReview: boolean;
  review?: KpiReview;
};

const clamp = (v: number) => Math.max(0, Math.min(100, v));

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function taskPeriodKey(task: HrTaskRow): string {
  const src = task.dueDate || task.completedAt || task.createdAt || "";
  return src.slice(0, 7);
}

export function taskStatsForPeriod(employeeId: string, periodKey: string): KpiTaskStats {
  const rows = loadHrTasks().filter((t) => taskVisibleToEmployee(t, employeeId) && taskPeriodKey(t) === periodKey);
  const today = new Date().toISOString().slice(0, 10);
  let completed = 0;
  let onTime = 0;
  let late = 0;
  let overdue = 0;
  for (const t of rows) {
    if (t.status === "completed") {
      completed += 1;
      const done = (t.completedAt || "").slice(0, 10);
      if (!t.dueDate || (done && done <= t.dueDate)) onTime += 1;
      else late += 1;
    } else if (t.dueDate && t.dueDate < today) {
      overdue += 1;
    }
  }
  return { total: rows.length, completed, onTime, late, open: rows.length - completed, overdue };
}

function bandScore(weight: number, deductionFromTotal: number): number {
  if (weight <= 0) return 100;
  return clamp((Math.max(0, weight - Math.min(weight, deductionFromTotal)) / weight) * 100);
}

function attendanceAxis(
  summary: ReturnType<typeof attendanceSummaryForPeriod>,
  periodKey: string,
  s: KpiSettings,
  absenceDeduction: number,
): KpiAxisResult {
  const workDays = workingDaysInMonth(periodKey) || 26;
  const allowed = s.policy.absenceFreeDays;
  const over = Math.max(0, summary.absenceDays - allowed);
  return {
    key: "attendance",
    score: round1(bandScore(s.weights.attendance, absenceDeduction)),
    weight: s.weights.attendance,
    details: [
      { label: "أيام الحضور", value: `${round1(summary.presentDays)} من ${workDays}` },
      { label: "أيام الغياب", value: String(round1(summary.absenceDays)) },
      { label: "المسموح بدون خصم", value: `${allowed} أيام` },
      {
        label: "أيام فوق المسموح",
        value: String(round1(over)),
        deducted: absenceDeduction,
      },
      {
        label: "الخصم من إجمالي KPI",
        value: `${round1(absenceDeduction)}%`,
        deducted: absenceDeduction,
      },
      ...(summary.absenceDays > s.policy.absenceFreeDays + 2
        ? [{ label: "ملاحظة", value: "أكثر من 7 أيام غياب — قاعدة الخصم الإضافي ستُحدَّد لاحقاً (الخصم مجمّد عند نسبة اليوم السابع)" }]
        : []),
    ],
    events: [],
  };
}

function punctualityAxis(
  summary: ReturnType<typeof attendanceSummaryForPeriod>,
  s: KpiSettings,
  late: ReturnType<typeof latePermissionDeductionFromTotal>,
): KpiAxisResult {
  return {
    key: "punctuality",
    score: round1(bandScore(s.weights.punctuality, late.deduction)),
    weight: s.weights.punctuality,
    details: [
      { label: "ساعات التأخير", value: String(round1(summary.delayHours)) },
      { label: "ساعات الأذونات", value: String(round1(summary.permissionHours)) },
      { label: "الإجمالي", value: String(round1(late.totalDelayHours)) },
      { label: "المسموح بدون خصم", value: `${s.policy.latePermissionFreeHours} ساعات` },
      {
        label: "ساعات زائدة",
        value: String(round1(late.extraHours)),
        deducted: late.deduction,
      },
      {
        label: "الخصم من إجمالي KPI",
        value: `${round1(late.deduction)}%`,
        deducted: late.deduction,
      },
    ],
    events: [],
  };
}

function manualCutAxis(
  key: "workErrors" | "tasks",
  weight: number,
  deduction: number,
  enteredPercent: number,
  details: KpiAxisResult["details"],
): KpiAxisResult {
  return {
    key,
    score: round1(bandScore(weight, deduction)),
    weight,
    details: [
      {
        label: "الخصم اليدوي من إجمالي KPI",
        value: `${round1(deduction)}%`,
        deducted: deduction,
      },
      ...(enteredPercent > deduction
        ? [{ label: "النسبة قبل سقف البند", value: `${round1(enteredPercent)}%` }]
        : []),
      ...details,
    ],
    events: [],
  };
}

export function computeEmployeeKpi(
  employee: StoredEmployee,
  periodKey: string,
  settings?: KpiSettings,
): EmployeeKpiResult {
  const loaded = settings || loadKpiSettings();
  const s: KpiSettings = { ...loaded, policy: { ...DEFAULT_KPI_POLICY, ...loaded.policy } };
  const summary = attendanceSummaryForPeriod(employee.id, periodKey);
  const stats = taskStatsForPeriod(employee.id, periodKey);
  const perf = summarizeByEmployee(periodKey).find((p) => p.employeeId === employee.id);
  const payrollRow = loadPayroll(periodKey).find((r) => r.id === employee.id);
  const baseSalary = parseNum(employee.salary);
  const penalties = (perf?.penalties || 0) + parseNum(payrollRow?.penalties);
  const penaltyDays = parseNum(payrollRow?.penaltyDays);
  const errorCount = loadPerformanceAdjustments().filter(
    (r) => r.employeeId === employee.id && r.month === periodKey && r.type === "penalty",
  ).length;
  const absenceDeduction = absenceDeductionFromTotal(summary.absenceDays, s.policy);
  const late = latePermissionDeductionFromTotal(summary.delayHours, summary.permissionHours, s.policy);
  const review = findKpiReview(employee.id, periodKey);
  const errW = s.weights.workErrors;
  const taskW = s.weights.tasks;
  const errEntered = percentFromCut(review?.workErrors, baseSalary);
  const taskEntered = percentFromCut(review?.tasks, baseSalary);
  const workErrorDeduction = round1(deductionFromCut(review?.workErrors, baseSalary, errW));
  const taskDeduction = round1(deductionFromCut(review?.tasks, baseSalary, taskW));

  const axes: Record<KpiAxisKey, KpiAxisResult> = {
    attendance: attendanceAxis(summary, periodKey, s, absenceDeduction),
    punctuality: punctualityAxis(summary, s, late),
    workErrors: manualCutAxis("workErrors", errW, workErrorDeduction, errEntered, [
      {
        label: "طريقة الخصم",
        value: !review?.workErrors
          ? "لا خصم يدوي"
          : review.workErrors.mode === "amount"
            ? `مبلغ ${Math.round(review.workErrors.value).toLocaleString("ar-EG")} ج.م = ${round1(errEntered)}% من الراتب`
            : `نسبة ${round1(review.workErrors.value)}%`,
      },
      { label: "جزاءات مسجّلة (مرجع)", value: `${Math.round(penalties).toLocaleString("ar-EG")} ج.م · ${errorCount} حركة` },
      { label: "أيام جزاء في المرتب (مرجع)", value: String(round1(penaltyDays)) },
    ]),
    tasks: manualCutAxis("tasks", taskW, taskDeduction, taskEntered, [
      {
        label: "طريقة الخصم",
        value: !review?.tasks
          ? "لا خصم يدوي"
          : review.tasks.mode === "amount"
            ? `مبلغ ${Math.round(review.tasks.value).toLocaleString("ar-EG")} ج.م = ${round1(taskEntered)}% من الراتب`
            : `نسبة ${round1(review.tasks.value)}%`,
      },
      { label: "مهام الفترة (مرجع)", value: `${stats.completed}/${stats.total} منجزة` },
      { label: "متأخرة / لم تُنجز", value: `${stats.late} / ${stats.overdue}` },
    ]),
  };
  for (const k of KPI_AXIS_KEYS) {
    axes[k] = { ...axes[k], events: collectAxisEvents(employee.id, periodKey, k, s) };
  }

  const errScore = axes.workErrors.score ?? 100;
  const taskScore = axes.tasks.score ?? 100;
  const errContribution = (errScore / 100) * errW;
  const taskContribution = (taskScore / 100) * taskW;
  const otherPool = Math.max(0, errW + taskW);
  const otherDeductions = otherKpiDeductionsFromPool(otherPool, errContribution + taskContribution);
  const score = round1(finalKpiScore(absenceDeduction, late.deduction, otherDeductions));

  const departments = loadDepartments(DEFAULT_DEPARTMENTS);
  const department = employee.departmentId
    ? getDepartmentPath(departments, employee.departmentId) || employee.department
    : employee.department;

  return {
    employeeId: employee.id,
    employeeName: employee.name,
    department: department || "—",
    position: employee.position || "—",
    periodKey,
    score,
    grade: kpiGrade(score, s),
    axes,
    attendance: summary,
    tasks: stats,
    penalties,
    penaltyDays,
    errorCount,
    baseSalary,
    absenceDeduction: round1(absenceDeduction),
    latePermissionDeduction: round1(late.deduction),
    workErrorDeduction,
    taskDeduction,
    permissionHours: summary.permissionHours,
    totalDelayHours: round1(late.totalDelayHours),
    hasManualReview: !!review,
    review,
  };
}

export function kpiEmployees(): StoredEmployee[] {
  return loadEmployees(DEFAULT_EMPLOYEES).filter((e) => !e.isDemo && !isPayrollDemoId(e.id));
}

export function computeAllKpis(periodKey: string, settings?: KpiSettings): EmployeeKpiResult[] {
  const s = settings || loadKpiSettings();
  return kpiEmployees()
    .map((e) => computeEmployeeKpi(e, periodKey, s))
    .sort((a, b) => b.score - a.score);
}

/** قائمة مفاتيح الأشهر من فترة إلى فترة (شاملة الطرفين) */
export function periodKeysBetween(fromKey: string, toKey: string): string[] {
  const [fy, fm] = fromKey.split("-").map(Number);
  const [ty, tm] = toKey.split("-").map(Number);
  if (!fy || !fm || !ty || !tm) return [fromKey];
  const keys: string[] = [];
  let y = fy;
  let m = fm;
  for (let guard = 0; guard < 240; guard++) {
    keys.push(`${y}-${String(m).padStart(2, "0")}`);
    if (y === ty && m === tm) break;
    if (y > ty || (y === ty && m > tm)) break;
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return keys;
}

/** متوسط درجة الموظف عبر عدة أشهر — للفترة المخصصة */
export function computeEmployeeKpiRange(
  employee: StoredEmployee,
  fromKey: string,
  toKey: string,
  settings?: KpiSettings,
): EmployeeKpiResult {
  const s = settings || loadKpiSettings();
  const keys = periodKeysBetween(fromKey, toKey);
  const results = keys.map((k) => computeEmployeeKpi(employee, k, s));
  if (results.length <= 1) return results[0];

  const base = results[results.length - 1];
  const axes = { ...base.axes };
  for (const k of KPI_AXIS_KEYS) {
    const scored = results.map((r) => r.axes[k].score).filter((v): v is number => typeof v === "number");
    axes[k] = {
      ...base.axes[k],
      score: scored.length ? round1(scored.reduce((a, b) => a + b, 0) / scored.length) : undefined,
      events: results.flatMap((r) => r.axes[k].events || []),
    };
  }
  const score = round1(results.reduce((sum, r) => sum + r.score, 0) / results.length);
  const sumBy = <T extends number>(pick: (r: EmployeeKpiResult) => T) => results.reduce((sum, r) => sum + pick(r), 0);

  return {
    ...base,
    periodKey: `${fromKey} → ${toKey}`,
    score,
    grade: kpiGrade(score, s),
    axes,
    tasks: {
      total: sumBy((r) => r.tasks.total),
      completed: sumBy((r) => r.tasks.completed),
      onTime: sumBy((r) => r.tasks.onTime),
      late: sumBy((r) => r.tasks.late),
      open: sumBy((r) => r.tasks.open),
      overdue: sumBy((r) => r.tasks.overdue),
    },
    penalties: sumBy((r) => r.penalties),
    penaltyDays: sumBy((r) => r.penaltyDays),
    errorCount: sumBy((r) => r.errorCount),
    absenceDeduction: round1(results.reduce((sum, r) => sum + r.absenceDeduction, 0) / results.length),
    latePermissionDeduction: round1(results.reduce((sum, r) => sum + r.latePermissionDeduction, 0) / results.length),
    workErrorDeduction: round1(results.reduce((sum, r) => sum + r.workErrorDeduction, 0) / results.length),
    taskDeduction: round1(results.reduce((sum, r) => sum + r.taskDeduction, 0) / results.length),
    permissionHours: round1(results.reduce((sum, r) => sum + r.permissionHours, 0)),
    totalDelayHours: round1(results.reduce((sum, r) => sum + r.totalDelayHours, 0)),
    hasManualReview: results.some((r) => r.hasManualReview),
  };
}

export function computeAllKpisRange(fromKey: string, toKey: string, settings?: KpiSettings): EmployeeKpiResult[] {
  const s = settings || loadKpiSettings();
  return kpiEmployees()
    .map((e) => computeEmployeeKpiRange(e, fromKey, toKey, s))
    .sort((a, b) => b.score - a.score);
}

export type KpiTrendPoint = { periodKey: string; label: string; score: number };

const AR_MONTHS_SHORT = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];

export function monthLabel(periodKey: string): string {
  const [y, m] = periodKey.split("-").map(Number);
  return `${AR_MONTHS_SHORT[(m || 1) - 1]} ${y || ""}`.trim();
}

/** آخر N شهر منتهية بالفترة المحددة */
export function recentPeriodKeys(endKey: string = currentPeriodKey(), months = 12): string[] {
  const [y, m] = endKey.split("-").map(Number);
  const keys: string[] = [];
  for (let i = months - 1; i >= 0; i--) {
    const d = new Date(y, (m || 1) - 1 - i, 1);
    keys.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
  }
  return keys;
}

export function kpiTrend(
  employee: StoredEmployee,
  endKey: string = currentPeriodKey(),
  months = 12,
  settings?: KpiSettings,
): KpiTrendPoint[] {
  const s = settings || loadKpiSettings();
  return recentPeriodKeys(endKey, months).map((k) => ({
    periodKey: k,
    label: monthLabel(k),
    score: computeEmployeeKpi(employee, k, s).score,
  }));
}

/** خصم باقي البنود = 100 − خصم الغياب − خصم التأخير − الدرجة النهائية */
export function kpiOtherDeduction(result: EmployeeKpiResult): number {
  return round1(Math.max(0, 100 - result.absenceDeduction - result.latePermissionDeduction - result.score));
}

export type KpiTimelineItem = KpiEvent & { axis: KpiAxisKey };

export function employeeKpiTimeline(result: EmployeeKpiResult): KpiTimelineItem[] {
  return KPI_AXIS_KEYS.flatMap((axis) =>
    (result.axes[axis].events || []).map((event) => ({ ...event, axis })),
  ).sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title, "ar"));
}

export type DepartmentKpi = { department: string; average: number; count: number };

export function departmentAverages(results: EmployeeKpiResult[]): DepartmentKpi[] {
  const map = new Map<string, { total: number; count: number }>();
  for (const r of results) {
    const cur = map.get(r.department) || { total: 0, count: 0 };
    cur.total += r.score;
    cur.count += 1;
    map.set(r.department, cur);
  }
  return [...map.entries()]
    .map(([department, v]) => ({ department, average: round1(v.total / v.count), count: v.count }))
    .sort((a, b) => b.average - a.average);
}
