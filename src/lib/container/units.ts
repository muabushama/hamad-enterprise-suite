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

export function mmToCm(mm: number): number {
  return mm / 10;
}

function normalizeNumericInput(raw: string): string {
  return String(raw ?? "")
    .trim()
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .replace(/[٫،]/g, ".")
    .replace(/,/g, "");
}

/** نص خانة السنتيمتر ← مليمتر للمحرك. فارغ أو غير رقم = undefined. */
export function parseCmInputToMm(raw: string): number | undefined {
  const t = normalizeNumericInput(raw);
  if (t === "" || t === "." || t === "-") return undefined;
  const n = Number(t);
  if (!Number.isFinite(n) || n < 0) return undefined;
  return Math.round(n * 10);
}

/** مليمتر مخزّن → نص للخانة بالسنتيمتر بدون أصفار زائدة */
export function formatCmInput(mm?: number): string {
  if (mm == null || !Number.isFinite(mm) || mm < 0) return "";
  const cm = mm / 10;
  if (Number.isInteger(cm)) return String(cm);
  return String(Math.round(cm * 1000) / 1000);
}

export function parsePlainNumber(raw: string): number | undefined {
  const t = normalizeNumericInput(raw);
  if (t === "" || t === "." || t === "-") return undefined;
  const n = Number(t);
  if (!Number.isFinite(n) || n < 0) return undefined;
  return n;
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

/** أبعاد مقروءة بالسنتيمتر — واجهة المستخدم */
export function fmtDimsCm(lMm: number, wMm: number, hMm: number): string {
  const one = (mm: number) => formatCmInput(mm) || "0";
  return `${one(lMm)} × ${one(wMm)} × ${one(hMm)} سم`;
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

/** القياس مع هامش الخطأ بالسنتيمتر */
export function fmtMeasurement(valueMm: number, errorMm?: number): string {
  const v = formatCmInput(valueMm) || "0";
  if (!errorMm || errorMm <= 0) return `${v} سم`;
  return `${v} ± ${formatCmInput(errorMm) || "0"} سم`;
}
