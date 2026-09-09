import { DEFAULT_EMPLOYEES, loadEmployees, type StoredEmployee } from "@/lib/employeesStorage";
import { DEFAULT_DEPARTMENTS, getDepartmentPath, loadDepartments } from "@/lib/departmentsStorage";
import { attendanceSummaryForPeriod, workingDaysInMonth } from "@/lib/payrollAttendance";
import { loadHrTasks, taskVisibleToEmployee, type HrTaskRow } from "@/lib/hrTasksStorage";
import { summarizeByEmployee } from "@/lib/performanceAdjustmentsStorage";
import { currentPeriodKey, loadPayroll } from "@/lib/payrollStorage";
import { isPayrollDemoId } from "@/lib/payrollDemoData";
import { findKpiReview, manualScoreOf } from "@/lib/hrKpiStorage";
import {
  KPI_AXIS_KEYS,
  kpiGrade,
  loadKpiSettings,
  type KpiAxisKey,
  type KpiGrade,
  type KpiSettings,
} from "@/lib/hrKpiSettings";

export type KpiAxisResult = {
  key: KpiAxisKey;
  /** الدرجة من 100 — undefined يعني لا توجد بيانات لهذا المحور */
  score?: number;
  /** الوزن الفعلي بعد إعادة التوزيع */
  weight: number;
  /** تفاصيل الخصومات المطبّقة */
  details: { label: string; value: string; deducted?: number }[];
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
  incentives: number;
  penaltyDays: number;
  baseSalary: number;
  hasManualReview: boolean;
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

function attendanceAxis(
  summary: ReturnType<typeof attendanceSummaryForPeriod>,
  periodKey: string,
  s: KpiSettings,
): KpiAxisResult {
  const d = s.deductions;
  const hasData = summary.presentDays + summary.absenceDays + summary.unpaidLeaveDays > 0;
  const workDays = workingDaysInMonth(periodKey) || 26;
  const absenceCut = summary.absenceDays * d.perAbsenceDay;
  const delayCut = summary.delayHours * d.perDelayHour;
  const earlyCut = summary.earlyLeaveHours * d.perEarlyHour;
  const excessCut = summary.timeExcessHours * d.perExcessHour;
  const leaveCut = summary.unpaidLeaveDays * d.perUnpaidLeaveDay;
  const score = clamp(100 - absenceCut - delayCut - earlyCut - excessCut - leaveCut);
  return {
    key: "attendance",
    score: hasData ? score : undefined,
    weight: s.weights.attendance,
    details: [
      { label: "أيام الحضور", value: `${round1(summary.presentDays)} من ${workDays}` },
      { label: "أيام الغياب", value: String(round1(summary.absenceDays)), deducted: absenceCut },
      { label: "ساعات التأخير", value: String(round1(summary.delayHours)), deducted: delayCut },
      { label: "ساعات الانصراف المبكر", value: String(round1(summary.earlyLeaveHours)), deducted: earlyCut },
      { label: "ساعات تجاوز الرصيد", value: String(round1(summary.timeExcessHours)), deducted: excessCut },
      { label: "إجازات غير مدفوعة", value: String(round1(summary.unpaidLeaveDays)), deducted: leaveCut },
    ],
  };
}

function tasksAxis(stats: KpiTaskStats, s: KpiSettings): KpiAxisResult {
  const completionWeight = Math.min(100, Math.max(0, s.taskCompletionWeight)) / 100;
  const onTimeWeight = 1 - completionWeight;
  const completionRate = stats.total ? stats.completed / stats.total : 0;
  const onTimeRate = stats.completed ? stats.onTime / stats.completed : 0;
  const lateCut = stats.late * s.deductions.perLateTask;
  const base = (completionRate * completionWeight + onTimeRate * onTimeWeight) * 100;
  return {
    key: "tasks",
    score: stats.total > 0 ? clamp(base - lateCut) : undefined,
    weight: s.weights.tasks,
    details: [
      { label: "إجمالي المهام", value: String(stats.total) },
      { label: "منجزة", value: String(stats.completed) },
      { label: "في الميعاد", value: String(stats.onTime) },
      { label: "متأخرة التسليم", value: String(stats.late), deducted: lateCut },
      { label: "متأخرة عن موعدها ولم تُنجز", value: String(stats.overdue) },
    ],
  };
}

function disciplineAxis(penalties: number, penaltyDays: number, baseSalary: number, s: KpiSettings): KpiAxisResult {
  const daysCut = penaltyDays * s.deductions.perPenaltyDay;
  const percent = baseSalary > 0 ? (penalties / baseSalary) * 100 : 0;
  const amountCut = percent * s.deductions.perPenaltyPercent;
  return {
    key: "discipline",
    score: clamp(100 - daysCut - amountCut),
    weight: s.weights.discipline,
    details: [
      { label: "أيام الجزاء", value: String(round1(penaltyDays)), deducted: daysCut },
      { label: "قيمة الجزاءات", value: `${Math.round(penalties).toLocaleString("ar-EG")} ج.م`, deducted: amountCut },
      { label: "نسبتها من الراتب", value: `${round1(percent)}%` },
    ],
  };
}

function initiativeAxis(incentives: number, baseSalary: number, s: KpiSettings): KpiAxisResult {
  const target = Math.max(0.1, s.incentiveTargetPercent);
  const percent = baseSalary > 0 ? (incentives / baseSalary) * 100 : 0;
  return {
    key: "initiative",
    score: baseSalary > 0 ? clamp((percent / target) * 100) : undefined,
    weight: s.weights.initiative,
    details: [
      { label: "الحوافز والمكافآت والمنح", value: `${Math.round(incentives).toLocaleString("ar-EG")} ج.م` },
      { label: "نسبتها من الراتب", value: `${round1(percent)}%` },
      { label: "النسبة المستهدفة", value: `${round1(target)}%` },
    ],
  };
}

function manualAxis(employeeId: string, periodKey: string, s: KpiSettings): KpiAxisResult {
  const review = findKpiReview(employeeId, periodKey);
  const score = manualScoreOf(review, s.criteria.map((c) => c.id));
  return {
    key: "manual",
    score,
    weight: s.weights.manual,
    details: s.criteria.map((c) => ({
      label: c.label,
      value: review?.scores?.[c.id] ? `${review.scores[c.id]} / 5` : "—",
    })),
  };
}

export function computeEmployeeKpi(
  employee: StoredEmployee,
  periodKey: string,
  settings?: KpiSettings,
): EmployeeKpiResult {
  const s = settings || loadKpiSettings();
  const summary = attendanceSummaryForPeriod(employee.id, periodKey);
  const stats = taskStatsForPeriod(employee.id, periodKey);
  const perf = summarizeByEmployee(periodKey).find((p) => p.employeeId === employee.id);
  const payrollRow = loadPayroll(periodKey).find((r) => r.id === employee.id);
  const baseSalary = Number(String(employee.salary || "0").replace(/,/g, "")) || 0;
  const penalties = (perf?.penalties || 0) + Number(String(payrollRow?.penalties || "0").replace(/,/g, "") || 0);
  const incentives = (perf?.incentives || 0) + (perf?.bonuses || 0) + (perf?.grants || 0);
  const penaltyDays = Number(String(payrollRow?.penaltyDays || "0").replace(/,/g, "")) || 0;

  const axes: Record<KpiAxisKey, KpiAxisResult> = {
    attendance: attendanceAxis(summary, periodKey, s),
    tasks: tasksAxis(stats, s),
    discipline: disciplineAxis(penalties, penaltyDays, baseSalary, s),
    initiative: initiativeAxis(incentives, baseSalary, s),
    manual: manualAxis(employee.id, periodKey, s),
  };

  // إعادة توزيع أوزان المحاور التي لا توجد لها بيانات على باقي المحاور
  const active = KPI_AXIS_KEYS.filter((k) => typeof axes[k].score === "number" && axes[k].weight > 0);
  const activeWeight = active.reduce((sum, k) => sum + axes[k].weight, 0);
  let score = 0;
  for (const k of KPI_AXIS_KEYS) {
    const effective = active.includes(k) && activeWeight > 0 ? (axes[k].weight / activeWeight) * 100 : 0;
    axes[k] = { ...axes[k], weight: round1(effective) };
    if (active.includes(k)) score += (axes[k].score as number) * (effective / 100);
  }
  score = round1(clamp(score));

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
    incentives,
    penaltyDays,
    baseSalary,
    hasManualReview: typeof axes.manual.score === "number",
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
    incentives: sumBy((r) => r.incentives),
    penaltyDays: sumBy((r) => r.penaltyDays),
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
