import { markSystemDataActive } from "@/lib/systemDataBackup";

const KEY = "erp_hr_kpi_reviews_v1";

/** درجة كل معيار من 5 */
export type KpiReview = {
  employeeId: string;
  periodKey: string;
  scores: Record<string, number>;
  note: string;
  reviewedBy: string;
  reviewedAt: string;
};

export function loadKpiReviews(): KpiReview[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as KpiReview[];
    return Array.isArray(parsed) ? parsed.filter((r) => r && r.employeeId && r.periodKey) : [];
  } catch {
    return [];
  }
}

export function saveKpiReviews(rows: KpiReview[]) {
  if (rows.length > 0) markSystemDataActive();
  localStorage.setItem(KEY, JSON.stringify(rows));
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
