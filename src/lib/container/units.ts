/** وحدة الحساب داخل المحرك = مليمتر (أعداد صحيحة). هذه الدوال للعرض فقط. */

export function mmToM(mm: number): number {
  return mm / 1000;
}

export function mToMm(m: number): number {
  return Math.round(m * 1000);
}

export function cmToMm(cm: number): number {
  return Math.round(cm * 10);
}

/** 5898 → "5.898 م" */
export function fmtMeters(mm: number, digits = 3): string {
  return `${(mm / 1000).toFixed(digits)} م`;
}

/** 5898 → "589.8 سم" */
export function fmtCm(mm: number, digits = 1): string {
  return `${(mm / 10).toFixed(digits)} سم`;
}

/** أبعاد مقروءة بالمتر */
export function fmtDims(lMm: number, wMm: number, hMm: number): string {
  return `${(lMm / 1000).toFixed(3)} × ${(wMm / 1000).toFixed(3)} × ${(hMm / 1000).toFixed(3)} م`;
}

/** أبعاد مقروءة بالمليمتر */
export function fmtDimsMm(lMm: number, wMm: number, hMm: number): string {
  return `${Math.round(lMm)} × ${Math.round(wMm)} × ${Math.round(hMm)} mm`;
}

export function fmtNum(n: number, digits = 0): string {
  return Number(n || 0).toLocaleString("ar-EG", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export function fmtKg(kg: number): string {
  return `${fmtNum(Math.round(kg))} كجم`;
}

export function fmtCbm(cbm: number): string {
  return `${fmtNum(cbm, 2)} م³`;
}

export function fmtPct(pct: number): string {
  return `${fmtNum(pct, 1)}%`;
}

/** القياس مع هامش الخطأ: 1200 ± 40 mm */
export function fmtMeasurement(valueMm: number, errorMm?: number): string {
  const v = Math.round(valueMm);
  if (!errorMm || errorMm <= 0) return `${v} mm`;
  return `${v} ± ${Math.round(errorMm)} mm`;
}
