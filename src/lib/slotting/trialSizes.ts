import type { ScoreItem } from "@/lib/slotting/scoring";

export type TrialSizeId = "product" | "small" | "medium" | "large";

export type TrialSizePreset = {
  id: Exclude<TrialSizeId, "product">;
  label: string;
  hint: string;
  lengthMm: number;
  widthMm: number;
  heightMm: number;
  weightKg: number;
};

/** ثلاثة مقاسات تجريبية للتجربة على منتجات المستخدم داخل محرك التسكين */
export const SLOTTING_TRIAL_SIZES: TrialSizePreset[] = [
  {
    id: "small",
    label: "صغير",
    hint: "كرتونة خفيفة — تناسب معظم الباكيات",
    lengthMm: 280,
    widthMm: 200,
    heightMm: 180,
    weightKg: 4,
  },
  {
    id: "medium",
    label: "متوسط",
    hint: "كرتونة قياسية — اختبار الاستغلال والتوازن",
    lengthMm: 450,
    widthMm: 350,
    heightMm: 300,
    weightKg: 12,
  },
  {
    id: "large",
    label: "كبير",
    hint: "كرتونة ضخمة — اختبار الوزن والمستويات المنخفضة",
    lengthMm: 580,
    widthMm: 450,
    heightMm: 400,
    weightKg: 25,
  },
];

const STORAGE_KEY = "erp_slotting_trial_size_v1";

export function trialSizeById(id: TrialSizeId): TrialSizePreset | null {
  if (id === "product") return null;
  return SLOTTING_TRIAL_SIZES.find((s) => s.id === id) || null;
}

export function loadTrialSizeId(): TrialSizeId {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (raw === "small" || raw === "medium" || raw === "large" || raw === "product") return raw;
  } catch {
    /* ignore */
  }
  return "product";
}

export function saveTrialSizeId(id: TrialSizeId) {
  try {
    sessionStorage.setItem(STORAGE_KEY, id);
  } catch {
    /* ignore */
  }
}

export function applyTrialSizeToItem(item: ScoreItem, preset: TrialSizePreset): ScoreItem {
  return {
    ...item,
    lengthMm: preset.lengthMm,
    widthMm: preset.widthMm,
    heightMm: preset.heightMm,
    weightKg: preset.weightKg,
  };
}

export function formatTrialSizeCm(preset: TrialSizePreset): string {
  return `${preset.lengthMm / 10}×${preset.widthMm / 10}×${preset.heightMm / 10} سم · ${preset.weightKg} كجم`;
}
