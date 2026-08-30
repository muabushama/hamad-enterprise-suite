import { isSeedDataDisabled, markSystemDataActive } from "@/lib/systemDataBackup";

const KEY = "erp_container_types_v1";

/** يُطلق عند أي تعديل في أنواع الحاويات لتحديث الشاشات المفتوحة */
export const CONTAINER_TYPES_EVENT = "erp-container-types-updated";

/** نوع حاوية — كل الأبعاد بالمليمتر والأوزان بالكيلوجرام */
export type ContainerType = {
  id: string;
  name: string;
  nameEn?: string;
  /** الطول الداخلي بالمليمتر */
  innerLengthMm: number;
  /** العرض الداخلي بالمليمتر */
  innerWidthMm: number;
  /** الارتفاع الداخلي بالمليمتر */
  innerHeightMm: number;
  /** عرض فتحة الباب بالمليمتر */
  doorWidthMm: number;
  /** ارتفاع فتحة الباب بالمليمتر */
  doorHeightMm: number;
  /** الوزن الإجمالي الأقصى (تير + حمولة) */
  maxGrossWeightKg: number;
  /** الحمولة القصوى للبضاعة */
  maxPayloadKg: number;
  /** السعة الداخلية المعلنة بالمتر المكعب — اختياري (تُحسب إن غابت) */
  ratedCbm?: number;
  isActive: boolean;
  notes?: string;
};

export const DEFAULT_CONTAINER_TYPES: ContainerType[] = [
  {
    id: "CNT-20STD",
    name: "20 قدم Standard",
    nameEn: "20FT Standard",
    innerLengthMm: 5898,
    innerWidthMm: 2350,
    innerHeightMm: 2350,
    doorWidthMm: 2337,
    doorHeightMm: 2261,
    maxGrossWeightKg: 30480,
    maxPayloadKg: 28130,
    isActive: true,
    notes: "الحمولة التقريبية 28,130–28,200 كجم",
  },
  {
    id: "CNT-40STD",
    name: "40 قدم Standard",
    nameEn: "40FT Standard",
    innerLengthMm: 12029,
    innerWidthMm: 2350,
    innerHeightMm: 2350,
    doorWidthMm: 2337,
    doorHeightMm: 2261,
    maxGrossWeightKg: 32500,
    maxPayloadKg: 28800,
    isActive: true,
  },
  {
    id: "CNT-40HC",
    name: "40 قدم High Cube",
    nameEn: "40FT High Cube",
    innerLengthMm: 12032,
    innerWidthMm: 2352,
    innerHeightMm: 2697,
    doorWidthMm: 2340,
    doorHeightMm: 2577,
    maxGrossWeightKg: 32500,
    maxPayloadKg: 28620,
    isActive: true,
  },
  {
    id: "CNT-45HC",
    name: "45 قدم High Cube",
    nameEn: "45FT High Cube",
    innerLengthMm: 13560,
    innerWidthMm: 2350,
    innerHeightMm: 2700,
    doorWidthMm: 2340,
    doorHeightMm: 2580,
    maxGrossWeightKg: 32500,
    maxPayloadKg: 27600,
    ratedCbm: 86,
    isActive: true,
    notes: "السعة الداخلية حوالي 86 م³",
  },
];

export function loadContainerTypes(): ContainerType[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return isSeedDataDisabled() ? [] : DEFAULT_CONTAINER_TYPES;
    const parsed = JSON.parse(raw) as ContainerType[];
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return isSeedDataDisabled() ? [] : DEFAULT_CONTAINER_TYPES;
    }
    return parsed.map(normalizeContainerType);
  } catch {
    return isSeedDataDisabled() ? [] : DEFAULT_CONTAINER_TYPES;
  }
}

export function saveContainerTypes(rows: ContainerType[]) {
  if (rows.length > 0) markSystemDataActive();
  localStorage.setItem(KEY, JSON.stringify(rows.map(normalizeContainerType)));
  try {
    window.dispatchEvent(new Event(CONTAINER_TYPES_EVENT));
  } catch {
    /* بيئة بلا window (اختبارات) */
  }
}

export function resetContainerTypes() {
  saveContainerTypes(DEFAULT_CONTAINER_TYPES);
}

function num(v: unknown, fallback = 0): number {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : fallback;
}

export function normalizeContainerType(t: ContainerType): ContainerType {
  const innerLengthMm = num(t.innerLengthMm, 5898);
  const innerWidthMm = num(t.innerWidthMm, 2350);
  const innerHeightMm = num(t.innerHeightMm, 2350);
  return {
    ...t,
    id: t.id || `CNT-${Date.now().toString(36)}`,
    name: String(t.name || "حاوية"),
    innerLengthMm,
    innerWidthMm,
    innerHeightMm,
    doorWidthMm: num(t.doorWidthMm, innerWidthMm),
    doorHeightMm: num(t.doorHeightMm, innerHeightMm),
    maxGrossWeightKg: num(t.maxGrossWeightKg, 30480),
    maxPayloadKg: num(t.maxPayloadKg, 28000),
    ratedCbm: t.ratedCbm && Number(t.ratedCbm) > 0 ? Number(t.ratedCbm) : undefined,
    isActive: t.isActive !== false,
    notes: t.notes?.trim() || undefined,
  };
}

/** السعة الداخلية بالمتر المكعب */
export function containerCbm(t: ContainerType): number {
  if (t.ratedCbm && t.ratedCbm > 0) return t.ratedCbm;
  return (t.innerLengthMm / 1000) * (t.innerWidthMm / 1000) * (t.innerHeightMm / 1000);
}

export function containerLabel(t: ContainerType): string {
  return `${t.name} — ${(t.innerLengthMm / 1000).toFixed(3)} × ${(t.innerWidthMm / 1000).toFixed(3)} × ${(t.innerHeightMm / 1000).toFixed(3)} م`;
}

export function nextContainerTypeId(rows: ContainerType[]): string {
  const n = rows.length + 1;
  return `CNT-${String(n).padStart(3, "0")}-${Date.now().toString(36).slice(-4)}`;
}
