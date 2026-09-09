import { markSystemDataActive } from "@/lib/systemDataBackup";

const KEY = "erp_hr_kpi_settings_v1";

export type KpiAxisKey = "attendance" | "tasks" | "discipline" | "initiative" | "manual";

export const KPI_AXIS_KEYS: KpiAxisKey[] = ["attendance", "tasks", "discipline", "initiative", "manual"];

export const KPI_AXIS_LABELS: Record<KpiAxisKey, string> = {
  attendance: "الانضباط والحضور",
  tasks: "إنجاز المهام",
  discipline: "الالتزام والجزاءات",
  initiative: "المبادرة والحوافز",
  manual: "تقييم المدير",
};

export const KPI_AXIS_HINTS: Record<KpiAxisKey, string> = {
  attendance: "يُحسب تلقائياً من سجل الحضور والانصراف والإجازات غير المدفوعة",
  tasks: "يُحسب تلقائياً من المهام المسندة للموظف خلال الفترة",
  discipline: "يُحسب تلقائياً من الجزاءات وأيام الجزاء في كشف المرتبات",
  initiative: "يُحسب تلقائياً من الحوافز والمكافآت والمنح منسوبة للراتب",
  manual: "يدخله المدير يدوياً — خمسة معايير من 5 نجوم",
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
  perDelayHour: "attendance",
  perEarlyHour: "attendance",
  perExcessHour: "attendance",
  perUnpaidLeaveDay: "attendance",
  perLateTask: "tasks",
  perPenaltyDay: "discipline",
  perPenaltyPercent: "discipline",
};

export type KpiGradeKey = "excellent" | "veryGood" | "good" | "fair" | "weak";

export type KpiSettings = {
  weights: Record<KpiAxisKey, number>;
  deductions: KpiDeductionSettings;
  /** وزن نسبة الإنجاز مقابل التسليم في الميعاد داخل محور المهام (0..100) */
  taskCompletionWeight: number;
  /** نسبة الحوافز للراتب التي توصل محور المبادرة إلى 100 */
  incentiveTargetPercent: number;
  /** حدود التقديرات — الحد الأدنى لكل تقدير */
  gradeThresholds: { excellent: number; veryGood: number; good: number; fair: number };
  criteria: KpiCriterion[];
};

export const DEFAULT_KPI_SETTINGS: KpiSettings = {
  weights: { attendance: 30, tasks: 25, discipline: 15, initiative: 10, manual: 20 },
  deductions: { ...DEFAULT_KPI_DEDUCTIONS },
  taskCompletionWeight: 60,
  incentiveTargetPercent: 10,
  gradeThresholds: { excellent: 90, veryGood: 80, good: 70, fair: 60 },
  criteria: DEFAULT_KPI_CRITERIA.map((c) => ({ ...c })),
};

function num(value: unknown, fallback: number): number {
  const parsed = typeof value === "number" ? value : Number(String(value ?? "").replace(/,/g, ""));
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

export function loadKpiSettings(): KpiSettings {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULT_KPI_SETTINGS, criteria: DEFAULT_KPI_CRITERIA.map((c) => ({ ...c })) };
    const p = JSON.parse(raw) as Partial<KpiSettings>;
    const weights = {} as Record<KpiAxisKey, number>;
    for (const k of KPI_AXIS_KEYS) weights[k] = num(p?.weights?.[k], DEFAULT_KPI_SETTINGS.weights[k]);
    const deductions = { ...DEFAULT_KPI_DEDUCTIONS };
    for (const k of Object.keys(DEFAULT_KPI_DEDUCTIONS) as (keyof KpiDeductionSettings)[]) {
      deductions[k] = num(p?.deductions?.[k], DEFAULT_KPI_DEDUCTIONS[k]);
    }
    const criteria = Array.isArray(p?.criteria) && p.criteria.length
      ? p.criteria.filter((c) => c && c.id).map((c) => ({ id: String(c.id), label: String(c.label || c.id) }))
      : DEFAULT_KPI_CRITERIA.map((c) => ({ ...c }));
    return {
      weights,
      deductions,
      taskCompletionWeight: Math.min(100, num(p?.taskCompletionWeight, DEFAULT_KPI_SETTINGS.taskCompletionWeight)),
      incentiveTargetPercent: Math.max(0.1, num(p?.incentiveTargetPercent, DEFAULT_KPI_SETTINGS.incentiveTargetPercent)),
      gradeThresholds: {
        excellent: num(p?.gradeThresholds?.excellent, DEFAULT_KPI_SETTINGS.gradeThresholds.excellent),
        veryGood: num(p?.gradeThresholds?.veryGood, DEFAULT_KPI_SETTINGS.gradeThresholds.veryGood),
        good: num(p?.gradeThresholds?.good, DEFAULT_KPI_SETTINGS.gradeThresholds.good),
        fair: num(p?.gradeThresholds?.fair, DEFAULT_KPI_SETTINGS.gradeThresholds.fair),
      },
      criteria,
    };
  } catch {
    return { ...DEFAULT_KPI_SETTINGS, criteria: DEFAULT_KPI_CRITERIA.map((c) => ({ ...c })) };
  }
}

export function saveKpiSettings(next: KpiSettings): KpiSettings {
  markSystemDataActive();
  localStorage.setItem(KEY, JSON.stringify(next));
  return next;
}

export function resetKpiSettings(): KpiSettings {
  return saveKpiSettings({ ...DEFAULT_KPI_SETTINGS, criteria: DEFAULT_KPI_CRITERIA.map((c) => ({ ...c })) });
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
  tasks: "#8b5cf6",
  discipline: "#f43f5e",
  initiative: "#f59e0b",
  manual: "#10b981",
};
