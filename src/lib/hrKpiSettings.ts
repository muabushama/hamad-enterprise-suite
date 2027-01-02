import { markSystemDataActive } from "@/lib/systemDataBackup";
import { readBusinessRaw, writeBusinessRaw } from "@/lib/erpStore";

const KEY = "erp_hr_kpi_settings_v2";

export type KpiAxisKey = "attendance" | "punctuality" | "workErrors" | "tasks";

export const KPI_AXIS_KEYS: KpiAxisKey[] = ["attendance", "punctuality", "workErrors", "tasks"];

/** الأوزان ثابتة: 15 غياب + 15 تأخير + 40 أخطاء عمل + 30 إنجاز مهام */
export const KPI_FIXED_AXIS_KEYS: KpiAxisKey[] = [...KPI_AXIS_KEYS];

export const KPI_AXIS_LABELS: Record<KpiAxisKey, string> = {
  attendance: "الغياب",
  punctuality: "التأخير",
  workErrors: "أخطاء عمل",
  tasks: "إنجاز مهام",
};

export const KPI_AXIS_HINTS: Record<KpiAxisKey, string> = {
  attendance: "وزن 15% — 5 أيام غياب بدون خصم، اليوم السادس −5% من الإجمالي، السابع −10% إضافية، وما بعد 7 أيام مجمّد",
  punctuality: "وزن 15% — 6 ساعات تأخير+أذونات بدون خصم، كل ساعة زائدة −5% من الإجمالي",
  workErrors: "وزن 40% — تقييم يدوي من كارت الموظف: نسبة من الإجمالي أو مبلغ يُحوَّل لنسبة من الراتب",
  tasks: "وزن 30% — تقييم يدوي من كارت الموظف: نسبة من الإجمالي أو مبلغ يُحوَّل لنسبة من الراتب",
};

export type KpiCriterion = { id: string; label: string };

export const DEFAULT_KPI_CRITERIA: KpiCriterion[] = [
  { id: "quality", label: "جودة العمل ودقته" },
  { id: "commitment", label: "الالتزام والانضباط" },
  { id: "teamwork", label: "التعاون مع الفريق" },
  { id: "initiative", label: "المبادرة وحل المشكلات" },
  { id: "safety", label: "الالتزام بالسلامة والتعليمات" },
];

/** معاملات الخصم — كلها قابلة للتعديل من شاشة الإعدادات */
export type KpiDeductionSettings = {
  /** نقاط تُخصم عن كل يوم غياب */
  perAbsenceDay: number;
  /** نقاط تُخصم عن كل ساعة تأخير */
  perDelayHour: number;
  /** نقاط تُخصم عن كل ساعة انصراف مبكر */
  perEarlyHour: number;
  /** نقاط تُخصم عن كل ساعة تتجاوز رصيد الوقت الشهري */
  perExcessHour: number;
  /** نقاط تُخصم عن كل يوم إجازة غير مدفوعة */
  perUnpaidLeaveDay: number;
  /** نقاط تُخصم عن كل مهمة سُلّمت متأخرة */
  perLateTask: number;
  /** نقاط تُخصم عن كل يوم جزاء في كشف المرتبات */
  perPenaltyDay: number;
  /** نقاط تُخصم عن كل 1% من قيمة الجزاءات منسوبة للراتب */
  perPenaltyPercent: number;
};

export const DEFAULT_KPI_DEDUCTIONS: KpiDeductionSettings = {
  perAbsenceDay: 10,
  perDelayHour: 2,
  perEarlyHour: 1.5,
  perExcessHour: 3,
  perUnpaidLeaveDay: 5,
  perLateTask: 5,
  perPenaltyDay: 10,
  perPenaltyPercent: 1.5,
};

export const KPI_DEDUCTION_LABELS: Record<keyof KpiDeductionSettings, string> = {
  perAbsenceDay: "خصم عن كل يوم غياب",
  perDelayHour: "خصم عن كل ساعة تأخير",
  perEarlyHour: "خصم عن كل ساعة انصراف مبكر",
  perExcessHour: "خصم عن كل ساعة تتجاوز رصيد الوقت",
  perUnpaidLeaveDay: "خصم عن كل يوم إجازة غير مدفوعة",
  perLateTask: "خصم عن كل مهمة متأخرة عن موعدها",
  perPenaltyDay: "خصم عن كل يوم جزاء",
  perPenaltyPercent: "خصم عن كل 1% جزاءات من الراتب",
};

export const KPI_DEDUCTION_AXIS: Record<keyof KpiDeductionSettings, KpiAxisKey> = {
  perAbsenceDay: "attendance",
  perDelayHour: "punctuality",
  perEarlyHour: "punctuality",
  perExcessHour: "punctuality",
  perUnpaidLeaveDay: "attendance",
  perLateTask: "tasks",
  perPenaltyDay: "workErrors",
  perPenaltyPercent: "workErrors",
};

/** مفاتيح الخصم القديمة لمحور الحضور — لم تعد تُستخدم (الحساب من سياسة الإجمالي) */
export const KPI_LEGACY_ATTENDANCE_DEDUCTION_KEYS: (keyof KpiDeductionSettings)[] = [
  "perAbsenceDay",
  "perDelayHour",
  "perEarlyHour",
  "perExcessHour",
  "perUnpaidLeaveDay",
];

/** قواعد الحضور والتأخير — الخصم من إجمالي الـ KPI (100%) مباشرة وليس من وزن البند 15% */
export type KpiAttendancePolicy = {
  /** أيام غياب بدون خصم */
  absenceFreeDays: number;
  /** خصم اليوم السادس من إجمالي الـ 100% */
  absenceDay6FromTotal: number;
  /** خصم إضافي لليوم السابع من إجمالي الـ 100% */
  absenceDay7FromTotal: number;
  /** ساعات تأخير + أذونات بدون خصم */
  latePermissionFreeHours: number;
  /** خصم كل ساعة زائدة من إجمالي الـ 100% */
  latePermissionPerExtraHourFromTotal: number;
};

export const DEFAULT_KPI_POLICY: KpiAttendancePolicy = {
  absenceFreeDays: 5,
  absenceDay6FromTotal: 5,
  absenceDay7FromTotal: 10,
  latePermissionFreeHours: 6,
  latePermissionPerExtraHourFromTotal: 5,
};

export const KPI_POLICY_LABELS: Record<keyof KpiAttendancePolicy, string> = {
  absenceFreeDays: "أيام الغياب المسموحة بدون خصم",
  absenceDay6FromTotal: "خصم اليوم السادس من إجمالي الـ KPI %",
  absenceDay7FromTotal: "خصم اليوم السابع الإضافي من إجمالي الـ KPI %",
  latePermissionFreeHours: "ساعات التأخير والأذونات المسموحة",
  latePermissionPerExtraHourFromTotal: "خصم كل ساعة زائدة من إجمالي الـ KPI %",
};

/** 0–5 أيام = 0، اليوم السادس = 5%، اليوم السابع = 15% تراكمي. ما بعد 7 أيام يُجمَّد عند نسبة اليوم السابع حتى تُحدَّد القاعدة. */
export function absenceDeductionFromTotal(absenceDays: number, policy: KpiAttendancePolicy = DEFAULT_KPI_POLICY): number {
  const days = Math.max(0, absenceDays);
  if (days <= policy.absenceFreeDays) return 0;
  if (days < policy.absenceFreeDays + 2) return policy.absenceDay6FromTotal;
  return policy.absenceDay6FromTotal + policy.absenceDay7FromTotal;
}

/**
 * TotalDelayHours = LateHours + PermissionHours
 * ExtraHours = max(0, TotalDelayHours − 6)
 * Deduction = ExtraHours × 5  (من إجمالي الـ KPI 100%)
 */
export function latePermissionDeductionFromTotal(
  lateHours: number,
  permissionHours: number,
  policy: KpiAttendancePolicy = DEFAULT_KPI_POLICY,
): { totalDelayHours: number; extraHours: number; deduction: number } {
  const totalDelayHours = Math.max(0, lateHours) + Math.max(0, permissionHours);
  const extraHours = Math.max(0, totalDelayHours - policy.latePermissionFreeHours);
  return {
    totalDelayHours,
    extraHours,
    deduction: extraHours * policy.latePermissionPerExtraHourFromTotal,
  };
}

/** خصم أخطاء العمل + إنجاز المهام من وعائهما (70%) = الوعاء − المساهمة الفعلية */
export function otherKpiDeductionsFromPool(otherPool: number, otherContribution: number): number {
  return Math.max(0, otherPool - otherContribution);
}

/**
 * Final KPI Score = 100% − Absence Deduction − Late & Permission Deduction − Other KPI Deductions
 */
export function finalKpiScore(
  absenceDeduction: number,
  latePermissionDeduction: number,
  otherKpiDeductions: number,
): number {
  const raw =
    100 -
    Math.max(0, absenceDeduction) -
    Math.max(0, latePermissionDeduction) -
    Math.max(0, otherKpiDeductions);
  return Math.max(0, Math.min(100, raw));
}

export type KpiGradeKey = "excellent" | "veryGood" | "good" | "fair" | "weak";

export type KpiSettings = {
  weights: Record<KpiAxisKey, number>;
  deductions: KpiDeductionSettings;
  policy: KpiAttendancePolicy;
  /** وزن نسبة الإنجاز مقابل التسليم في الميعاد داخل محور المهام (0..100) */
  taskCompletionWeight: number;
  /** حدود التقديرات — الحد الأدنى لكل تقدير */
  gradeThresholds: { excellent: number; veryGood: number; good: number; fair: number };
};

export const DEFAULT_KPI_SETTINGS: KpiSettings = {
  weights: { attendance: 15, punctuality: 15, workErrors: 40, tasks: 30 },
  deductions: { ...DEFAULT_KPI_DEDUCTIONS },
  policy: { ...DEFAULT_KPI_POLICY },
  taskCompletionWeight: 70,
  gradeThresholds: { excellent: 90, veryGood: 80, good: 70, fair: 60 },
};

function num(value: unknown, fallback: number): number {
  const parsed = typeof value === "number" ? value : Number(String(value ?? "").replace(/,/g, ""));
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

function migrateWeights(_stored?: Partial<Record<KpiAxisKey, number>>): Record<KpiAxisKey, number> {
  return { ...DEFAULT_KPI_SETTINGS.weights };
}

export function loadKpiSettings(): KpiSettings {
  try {
    const raw = readBusinessRaw(KEY);
    if (!raw) return { ...DEFAULT_KPI_SETTINGS, policy: { ...DEFAULT_KPI_POLICY }, deductions: { ...DEFAULT_KPI_DEDUCTIONS } };
    const p = JSON.parse(raw) as Partial<KpiSettings> & { weights?: Partial<Record<KpiAxisKey, number>> };
    const weights = migrateWeights(p?.weights);
    const deductions = { ...DEFAULT_KPI_DEDUCTIONS };
    for (const k of Object.keys(DEFAULT_KPI_DEDUCTIONS) as (keyof KpiDeductionSettings)[]) {
      deductions[k] = num(p?.deductions?.[k], DEFAULT_KPI_DEDUCTIONS[k]);
    }
    const policy = { ...DEFAULT_KPI_POLICY };
    for (const k of Object.keys(DEFAULT_KPI_POLICY) as (keyof KpiAttendancePolicy)[]) {
      policy[k] = num(p?.policy?.[k], DEFAULT_KPI_POLICY[k]);
    }
    return {
      weights,
      deductions,
      policy,
      taskCompletionWeight: Math.min(100, num(p?.taskCompletionWeight, DEFAULT_KPI_SETTINGS.taskCompletionWeight)),
      gradeThresholds: {
        excellent: num(p?.gradeThresholds?.excellent, DEFAULT_KPI_SETTINGS.gradeThresholds.excellent),
        veryGood: num(p?.gradeThresholds?.veryGood, DEFAULT_KPI_SETTINGS.gradeThresholds.veryGood),
        good: num(p?.gradeThresholds?.good, DEFAULT_KPI_SETTINGS.gradeThresholds.good),
        fair: num(p?.gradeThresholds?.fair, DEFAULT_KPI_SETTINGS.gradeThresholds.fair),
      },
    };
  } catch {
    return { ...DEFAULT_KPI_SETTINGS, policy: { ...DEFAULT_KPI_POLICY }, deductions: { ...DEFAULT_KPI_DEDUCTIONS } };
  }
}

export function saveKpiSettings(next: KpiSettings): KpiSettings {
  markSystemDataActive();
  const locked: KpiSettings = { ...next, weights: { ...DEFAULT_KPI_SETTINGS.weights } };
  void writeBusinessRaw(KEY, JSON.stringify(locked));
  return locked;
}

export function resetKpiSettings(): KpiSettings {
  return saveKpiSettings({
    ...DEFAULT_KPI_SETTINGS,
    deductions: { ...DEFAULT_KPI_DEDUCTIONS },
    policy: { ...DEFAULT_KPI_POLICY },
  });
}

export function totalWeight(weights: Record<KpiAxisKey, number>): number {
  return KPI_AXIS_KEYS.reduce((sum, k) => sum + (weights[k] || 0), 0);
}

export type KpiGrade = {
  key: KpiGradeKey;
  label: string;
  /** لون النص والأيقونة */
  text: string;
  /** خلفية خفيفة + حدود */
  tint: string;
  /** لون خام للرسوم البيانية */
  hex: string;
};

const GRADES: Record<KpiGradeKey, Omit<KpiGrade, "key">> = {
  excellent: { label: "ممتاز", text: "text-emerald-600", tint: "bg-emerald-500/10 border-emerald-500/30", hex: "#10b981" },
  veryGood: { label: "جيد جداً", text: "text-teal-600", tint: "bg-teal-500/10 border-teal-500/30", hex: "#14b8a6" },
  good: { label: "جيد", text: "text-sky-600", tint: "bg-sky-500/10 border-sky-500/30", hex: "#0ea5e9" },
  fair: { label: "مقبول", text: "text-amber-600", tint: "bg-amber-500/10 border-amber-500/30", hex: "#f59e0b" },
  weak: { label: "ضعيف", text: "text-rose-600", tint: "bg-rose-500/10 border-rose-500/30", hex: "#f43f5e" },
};

export function kpiGrade(score: number, settings?: KpiSettings): KpiGrade {
  const t = (settings || loadKpiSettings()).gradeThresholds;
  const key: KpiGradeKey =
    score >= t.excellent ? "excellent"
    : score >= t.veryGood ? "veryGood"
    : score >= t.good ? "good"
    : score >= t.fair ? "fair"
    : "weak";
  return { key, ...GRADES[key] };
}

export const KPI_AXIS_COLORS: Record<KpiAxisKey, string> = {
  attendance: "#0ea5e9",
  punctuality: "#6366f1",
  workErrors: "#f43f5e",
  tasks: "#10b981",
};
