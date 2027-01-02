import { markSystemDataActive } from "@/lib/systemDataBackup";
import { readBusinessRaw, writeBusinessRaw } from "@/lib/erpStore";

const KEY = "erp_hr_kpi_reviews_v1";

export type KpiCutMode = "percent" | "amount";

export type KpiManualCut = {
  mode: KpiCutMode;
  value: number;
  note?: string;
};

/** تقييم يدوي للفترة — خصم أخطاء العمل وإنجاز المهام */
export type KpiReview = {
  employeeId: string;
  periodKey: string;
  scores: Record<string, number>;
  note: string;
  reviewedBy: string;
  reviewedAt: string;
  workErrors?: KpiManualCut;
  tasks?: KpiManualCut;
  /** مكافأة إتمام المهام — مبلغ أو نسبة من الراتب الأساسي، بتتضاف على المرتب الشهري */
  taskBonus?: KpiManualCut;
};

export function loadKpiReviews(): KpiReview[] {
  try {
    const raw = readBusinessRaw(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as KpiReview[];
    return Array.isArray(parsed) ? parsed.filter((r) => r && r.employeeId && r.periodKey) : [];
  } catch {
    return [];
  }
}

export function saveKpiReviews(rows: KpiReview[]) {
  if (rows.length > 0) markSystemDataActive();
  void writeBusinessRaw(KEY, JSON.stringify(rows));
}

export function findKpiReview(employeeId: string, periodKey: string): KpiReview | undefined {
  return loadKpiReviews().find((r) => r.employeeId === employeeId && r.periodKey === periodKey);
}

export function upsertKpiReview(input: Omit<KpiReview, "reviewedAt">): KpiReview {
  const next: KpiReview = { ...input, reviewedAt: new Date().toISOString() };
  const rows = loadKpiReviews().filter(
    (r) => !(r.employeeId === input.employeeId && r.periodKey === input.periodKey),
  );
  saveKpiReviews([next, ...rows]);
  return next;
}

export function deleteKpiReview(employeeId: string, periodKey: string) {
  saveKpiReviews(loadKpiReviews().filter((r) => !(r.employeeId === employeeId && r.periodKey === periodKey)));
}

function cutNum(value: unknown): number {
  const parsed = typeof value === "number" ? value : Number(String(value ?? "").replace(/,/g, ""));
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

export function normalizeCut(raw?: KpiManualCut | null): KpiManualCut | undefined {
  if (!raw) return undefined;
  const value = cutNum(raw.value);
  if (value <= 0) return undefined;
  return {
    mode: raw.mode === "amount" ? "amount" : "percent",
    value,
    note: raw.note?.trim() || undefined,
  };
}

/** النسبة من إجمالي الـ KPI 100% — المبلغ = (المبلغ ÷ الراتب) × 100 */
export function percentFromCut(cut: KpiManualCut | undefined, baseSalary: number): number {
  const n = normalizeCut(cut);
  if (!n) return 0;
  if (n.mode === "percent") return n.value;
  if (!(baseSalary > 0)) return 0;
  return (n.value / baseSalary) * 100;
}

/** الخصم من الإجمالي، بحد أقصى وزن البند */
export function deductionFromCut(cut: KpiManualCut | undefined, baseSalary: number, weight: number): number {
  const cap = Math.max(0, weight);
  const raw = percentFromCut(cut, baseSalary);
  return Math.max(0, Math.min(cap, raw));
}

/** متوسط درجات المعايير محوّلاً إلى 100 — أو undefined لو لا يوجد تقييم */
export function manualScoreOf(review: KpiReview | undefined, criteriaIds: string[]): number | undefined {
  if (!review) return undefined;
  const values = criteriaIds
    .map((id) => review.scores?.[id])
    .filter((v): v is number => typeof v === "number" && v > 0);
  if (values.length === 0) return undefined;
  const avg = values.reduce((s, v) => s + v, 0) / values.length;
  return Math.max(0, Math.min(100, (avg / 5) * 100));
}
