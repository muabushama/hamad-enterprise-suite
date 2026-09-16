import { DEFAULT_OT_AFTER_HOUR, DEFAULT_SHIFT_START } from "@/lib/attendanceUtils";
import { loadAttendance } from "@/lib/attendanceStorage";
import { aggregateDayMetrics, groupAttendanceByDate, hasCheckIn } from "@/lib/attendanceSessions";
import { DEFAULT_EMPLOYEES, loadEmployees } from "@/lib/employeesStorage";
import { loadLeaves } from "@/lib/leavesStorage";
import { isTimeOffLeaveName } from "@/lib/leaveTypesStorage";
import { getDemoAttendance } from "@/lib/payrollDemoData";
import { attendanceSummaryForPeriod } from "@/lib/payrollAttendance";
import { loadShifts, DEFAULT_SHIFTS } from "@/lib/shiftsStorage";
import { loadPerformanceAdjustments } from "@/lib/performanceAdjustmentsStorage";
import { n as parseNum } from "@/lib/islamPayrollEngine";
import { deductionFromCut, findKpiReview, percentFromCut } from "@/lib/hrKpiStorage";
import type { KpiAxisKey, KpiSettings } from "@/lib/hrKpiSettings";
import { absenceDeductionFromTotal, latePermissionDeductionFromTotal, loadKpiSettings } from "@/lib/hrKpiSettings";

export type KpiEventKind = "cut" | "plus" | "info";

export type KpiEvent = {
  date: string;
  when: string;
  title: string;
  detail: string;
  impact?: number;
  kind: KpiEventKind;
};

function formatDay(iso: string): string {
  const d = new Date(`${iso.slice(0, 10)}T12:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("ar-EG", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}

function hoursLabel(h: number): string {
  return `${h.toLocaleString("ar-EG", { maximumFractionDigits: 2 })} ساعة`;
}

export function collectAxisEvents(
  employeeId: string,
  periodKey: string,
  axis: KpiAxisKey,
  settings?: KpiSettings,
): KpiEvent[] {
  const s = settings || loadKpiSettings();
  if (axis === "attendance") return attendanceEvents(employeeId, periodKey, s);
  if (axis === "punctuality") return punctualityEvents(employeeId, periodKey, s);
  if (axis === "workErrors") return workErrorEvents(employeeId, periodKey, s);
  return taskEvents(employeeId, periodKey, s);
}

function attendanceEvents(employeeId: string, periodKey: string, s: KpiSettings): KpiEvent[] {
  const events: KpiEvent[] = [];
  const records = [...loadAttendance(), ...getDemoAttendance()].filter(
    (r) => r.employeeId === employeeId && r.date?.startsWith(periodKey),
  );
  const policy = s.policy;
  const absenceDates: string[] = [];
  for (const [date, dayRows] of groupAttendanceByDate(records)) {
    const punches = dayRows.filter(hasCheckIn);
    if (!punches.length && dayRows.some((r) => r.status === "inactive")) absenceDates.push(date);
  }
  absenceDates.sort();

  absenceDates.forEach((date, index) => {
    const dayNo = index + 1;
    if (dayNo <= policy.absenceFreeDays) {
      events.push({
        date,
        when: formatDay(date),
        title: `غياب ضمن المسموح (${dayNo} من ${policy.absenceFreeDays})`,
        detail: `لم يُسجَّل حضور — حتى ${policy.absenceFreeDays} أيام غياب في الشهر لا تُخصم من إجمالي الـ KPI.`,
        kind: "info",
      });
      return;
    }
    if (dayNo === policy.absenceFreeDays + 1) {
      events.push({
        date,
        when: formatDay(date),
        title: "اليوم السادس من الغياب",
        detail: `تجاوز الحد المسموح (${policy.absenceFreeDays} أيام) — خُصم ${policy.absenceDay6FromTotal}% من إجمالي الـ KPI (100%) وليس من وزن بند الحضور.`,
        impact: -policy.absenceDay6FromTotal,
        kind: "cut",
      });
      return;
    }
    if (dayNo === policy.absenceFreeDays + 2) {
      events.push({
        date,
        when: formatDay(date),
        title: "اليوم السابع من الغياب",
        detail: `خصم إضافي تراكمي ${policy.absenceDay7FromTotal}% من إجمالي الـ KPI. الإجمالي حتى الآن ${policy.absenceDay6FromTotal + policy.absenceDay7FromTotal}%.`,
        impact: -policy.absenceDay7FromTotal,
        kind: "cut",
      });
      return;
    }
    events.push({
      date,
      when: formatDay(date),
      title: `غياب إضافي (اليوم ${dayNo})`,
      detail: "أكثر من 7 أيام غياب — قاعدة الخصم الإضافي ستُحدَّد لاحقاً. الخصم الحالي مجمّد عند نسبة اليوم السابع.",
      kind: "info",
    });
  });

  const summary = attendanceSummaryForPeriod(employeeId, periodKey);
  const totalCut = absenceDeductionFromTotal(summary.absenceDays, policy);
  events.push({
    date: `${periodKey}-01`,
    when: `شهر ${periodKey}`,
    title: totalCut > 0 ? "إجمالي خصم الغياب من KPI" : "بند الحضور والغياب مكتمل",
    detail:
      totalCut > 0
        ? `${roundHours(summary.absenceDays)} أيام غياب · الخصم ${roundHours(totalCut)}% من إجمالي الـ KPI.`
        : `${roundHours(summary.absenceDays)} أيام غياب ضمن الحد المسموح (${policy.absenceFreeDays} أيام) — لا خصم.`,
    kind: totalCut > 0 ? "cut" : "plus",
  });

  return events.sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title, "ar"));
}

function roundHours(v: number): string {
  return v.toLocaleString("ar-EG", { maximumFractionDigits: 1 });
}

function punctualityEvents(employeeId: string, periodKey: string, s: KpiSettings): KpiEvent[] {
  const events: KpiEvent[] = [];
  const emp = loadEmployees(DEFAULT_EMPLOYEES).find((e) => e.id === employeeId);
  const shifts = loadShifts(DEFAULT_SHIFTS);
  const shift = shifts.find((x) => x.id === emp?.shiftId);
  const otAfter = emp?.overtimeAfterHour || DEFAULT_OT_AFTER_HOUR;
  const records = [...loadAttendance(), ...getDemoAttendance()].filter(
    (r) => r.employeeId === employeeId && r.date?.startsWith(periodKey),
  );

  for (const [date, dayRows] of groupAttendanceByDate(records)) {
    const punches = dayRows.filter(hasCheckIn);
    if (!punches.length) continue;
    const dayShift = shifts.find((x) => x.id === punches[0].shiftId) || shift;
    const start = dayShift?.startTime || DEFAULT_SHIFT_START;
    const m = aggregateDayMetrics(punches, dayShift, otAfter);
    const firstIn = punches[0].checkIn;
    const lastOut = [...punches].reverse().find((p) => p.checkOut && p.checkOut !== "-")?.checkOut || "—";
    const location = punches[0].workLocationName || punches[0].checkInLocation || "";
    const bits: string[] = [`حضور ${firstIn}`, `انصراف ${lastOut}`];
    if (location) bits.push(location);
    if (dayShift?.name || punches[0].shiftName) bits.push(`الشيفت ${dayShift?.name || punches[0].shiftName} يبدأ ${start}`);

    if (m.delayMin > 0) {
      events.push({
        date,
        when: formatDay(date),
        title: "تأخير عن بداية الشيفت",
        detail: `${bits.join(" · ")} — التأخير ${Math.round(m.delayMin)} دقيقة. يُجمع مع الأذونات في رصيد ${s.policy.latePermissionFreeHours} ساعات شهرياً.`,
        kind: "info",
      });
    } else {
      events.push({
        date,
        when: formatDay(date),
        title: "حضور في الميعاد",
        detail: bits.join(" · "),
        kind: "info",
      });
    }
  }

  const [y, mo] = periodKey.split("-").map(Number);
  const monthStart = new Date(y, mo - 1, 1);
  const monthEnd = new Date(y, mo, 0);
  for (const leave of loadLeaves().filter(
    (l) =>
      l.employeeId === employeeId &&
      l.status === "approved" &&
      (l.category === "time_off" || isTimeOffLeaveName(l.type)),
  )) {
    const from = new Date(leave.from);
    const to = new Date(leave.to || leave.from);
    if (to < monthStart || from > monthEnd) continue;
    const hours = leave.hours && leave.hours > 0 ? leave.hours : 0;
    events.push({
      date: leave.from,
      when: `${formatDay(leave.from)}${leave.to && leave.to !== leave.from ? ` — ${formatDay(leave.to)}` : ""}`,
      title: "إذن / راحة معتمدة",
      detail: `${leave.type || "أذن"} · ${hours > 0 ? hoursLabel(hours) : `${leave.days || 1} يوم`}${leave.reason ? ` · ${leave.reason}` : ""} — تُجمع مع ساعات التأخير في الرصيد الشهري.`,
      kind: "info",
    });
  }

  const summary = attendanceSummaryForPeriod(employeeId, periodKey);
  const late = latePermissionDeductionFromTotal(summary.delayHours, summary.permissionHours, s.policy);
  events.push({
    date: `${periodKey}-28`,
    when: `شهر ${periodKey}`,
    title: late.deduction > 0 ? "خصم التأخير والأذونات من إجمالي KPI" : "رصيد التأخير والأذونات ضمن المسموح",
    detail: `تأخير ${hoursLabel(summary.delayHours)} + أذونات ${hoursLabel(summary.permissionHours)} = ${hoursLabel(late.totalDelayHours)}. المسموح ${hoursLabel(s.policy.latePermissionFreeHours)}. الزائد ${hoursLabel(late.extraHours)} × ${s.policy.latePermissionPerExtraHourFromTotal}% = ${roundHours(late.deduction)}% من إجمالي الـ KPI.`,
    impact: late.deduction > 0 ? -late.deduction : undefined,
    kind: late.deduction > 0 ? "cut" : "plus",
  });

  return events.sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title, "ar"));
}

function taskEvents(employeeId: string, periodKey: string, s: KpiSettings): KpiEvent[] {
  const events: KpiEvent[] = [];
  const emp = loadEmployees(DEFAULT_EMPLOYEES).find((e) => e.id === employeeId);
  const salary = parseNum(emp?.salary);
  const review = findKpiReview(employeeId, periodKey);
  const cut = review?.tasks;
  const entered = percentFromCut(cut, salary);
  const deducted = deductionFromCut(cut, salary, s.weights.tasks);
  if (cut && cut.value > 0) {
    events.push({
      date: (review?.reviewedAt || `${periodKey}-01`).slice(0, 10),
      when: `شهر ${periodKey}`,
      title: "خصم يدوي — إنجاز مهام",
      detail:
        cut.mode === "amount"
          ? `مبلغ ${Math.round(cut.value).toLocaleString("ar-EG")} ج.م من راتب ${Math.round(salary).toLocaleString("ar-EG")} ج.م = ${entered.toLocaleString("ar-EG", { maximumFractionDigits: 1 })}% · الخصم من الإجمالي ${deducted.toLocaleString("ar-EG", { maximumFractionDigits: 1 })}% (سقف البند ${s.weights.tasks}%).${cut.note ? ` · ${cut.note}` : ""}`
          : `نسبة ${cut.value.toLocaleString("ar-EG", { maximumFractionDigits: 1 })}% · الخصم من الإجمالي ${deducted.toLocaleString("ar-EG", { maximumFractionDigits: 1 })}% (سقف البند ${s.weights.tasks}%).${cut.note ? ` · ${cut.note}` : ""}`,
      impact: deducted > 0 ? -deducted : undefined,
      kind: deducted > 0 ? "cut" : "info",
    });
  } else {
    events.push({
      date: `${periodKey}-01`,
      when: `شهر ${periodKey}`,
      title: "إنجاز مهام بدون خصم يدوي",
      detail: `وزن البند ${s.weights.tasks}% كامل ما لم يُسجَّل خصم على كارت الموظف.`,
      kind: "plus",
    });
  }
  return events;
}

function workErrorEvents(employeeId: string, periodKey: string, s: KpiSettings): KpiEvent[] {
  const events: KpiEvent[] = [];
  const emp = loadEmployees(DEFAULT_EMPLOYEES).find((e) => e.id === employeeId);
  const salary = parseNum(emp?.salary);
  const review = findKpiReview(employeeId, periodKey);
  const cut = review?.workErrors;
  const entered = percentFromCut(cut, salary);
  const deducted = deductionFromCut(cut, salary, s.weights.workErrors);
  if (cut && cut.value > 0) {
    events.push({
      date: (review?.reviewedAt || `${periodKey}-01`).slice(0, 10),
      when: `شهر ${periodKey}`,
      title: "خصم يدوي — أخطاء عمل",
      detail:
        cut.mode === "amount"
          ? `مبلغ ${Math.round(cut.value).toLocaleString("ar-EG")} ج.م من راتب ${Math.round(salary).toLocaleString("ar-EG")} ج.م = ${entered.toLocaleString("ar-EG", { maximumFractionDigits: 1 })}% · الخصم من الإجمالي ${deducted.toLocaleString("ar-EG", { maximumFractionDigits: 1 })}% (سقف البند ${s.weights.workErrors}%).${cut.note ? ` · ${cut.note}` : ""}`
          : `نسبة ${cut.value.toLocaleString("ar-EG", { maximumFractionDigits: 1 })}% · الخصم من الإجمالي ${deducted.toLocaleString("ar-EG", { maximumFractionDigits: 1 })}% (سقف البند ${s.weights.workErrors}%).${cut.note ? ` · ${cut.note}` : ""}`,
      impact: deducted > 0 ? -deducted : undefined,
      kind: deducted > 0 ? "cut" : "info",
    });
  } else {
    events.push({
      date: `${periodKey}-01`,
      when: `شهر ${periodKey}`,
      title: "أخطاء عمل بدون خصم يدوي",
      detail: `وزن البند ${s.weights.workErrors}% كامل ما لم يُسجَّل خصم على كارت الموظف.`,
      kind: "plus",
    });
  }
  for (const row of loadPerformanceAdjustments().filter((r) => r.employeeId === employeeId && r.month === periodKey && r.type === "penalty")) {
    events.push({
      date: row.date || row.createdAt.slice(0, 10),
      when: formatDay(row.date || row.createdAt),
      title: "جزاء مسجّل (مرجع — لا يُخصم تلقائياً)",
      detail: `${row.note || "بدون بيان"} · ${Math.round(row.amount).toLocaleString("ar-EG")} ج.م`,
      kind: "info",
    });
  }
  return events.sort((a, b) => a.date.localeCompare(b.date));
}
