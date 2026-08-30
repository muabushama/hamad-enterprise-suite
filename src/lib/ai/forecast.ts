/**
 * محرك التحليل والتوقع — انحدار خطي + متوسط متحرك + موسمية بسيطة.
 * كل التوقعات تُحسب من سلاسل حقيقية داخل النظام، مع فاصل ثقة معلن.
 */
import type { MoneyPoint } from "@/lib/ai/systemIndex";

export type ForecastMethod = "linear" | "moving_average" | "seasonal_naive" | "insufficient";

export type ForecastPoint = {
  month: string;
  value: number;
  low: number;
  high: number;
};

export type ForecastResult = {
  method: ForecastMethod;
  methodLabel: string;
  history: MoneyPoint[];
  points: ForecastPoint[];
  /** ميل الاتجاه لكل شهر */
  slope: number;
  /** معامل التحديد R² 0-1 */
  r2: number;
  /** نسبة النمو الشهري المتوقعة */
  growthPct: number;
  confidence: number;
  notes: string[];
};

const METHOD_LABEL: Record<ForecastMethod, string> = {
  linear: "انحدار خطي على الاتجاه العام",
  moving_average: "متوسط متحرك للأشهر الأخيرة",
  seasonal_naive: "موسمية سنوية (نفس الشهر من العام السابق)",
  insufficient: "بيانات غير كافية للتوقع",
};

export function nextMonth(month: string): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(y, (m || 1) - 1 + 1, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function monthLabelAr(month: string): string {
  const [y, m] = month.split("-").map(Number);
  if (!y || !m) return month;
  return new Date(y, m - 1, 1).toLocaleDateString("ar-EG", { month: "long", year: "numeric" });
}

function linreg(values: number[]): { slope: number; intercept: number; r2: number } {
  const n = values.length;
  if (n < 2) return { slope: 0, intercept: values[0] ?? 0, r2: 0 };
  const meanX = (n - 1) / 2;
  const meanY = values.reduce((a, b) => a + b, 0) / n;
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  values.forEach((y, x) => {
    sxy += (x - meanX) * (y - meanY);
    sxx += (x - meanX) ** 2;
    syy += (y - meanY) ** 2;
  });
  const slope = sxx > 0 ? sxy / sxx : 0;
  const intercept = meanY - slope * meanX;
  const r2 = syy > 0 ? Math.max(0, Math.min(1, (sxy * sxy) / (sxx * syy))) : 0;
  return { slope, intercept, r2 };
}

/** توقع الأشهر القادمة لسلسلة شهرية */
export function forecastSeries(history: MoneyPoint[], horizon = 3): ForecastResult {
  const clean = history.filter((p) => p.month);
  const values = clean.map((p) => p.value);
  const notes: string[] = [];

  if (clean.length === 0) {
    return {
      method: "insufficient",
      methodLabel: METHOD_LABEL.insufficient,
      history: clean,
      points: [],
      slope: 0,
      r2: 0,
      growthPct: 0,
      confidence: 0,
      notes: ["مفيش سلسلة شهرية — أول ما تتسجل فواتير بتاريخ، التوقع بيتحسب فوراً."],
    };
  }

  /** شهر واحد يكفي: نثبّت آخر قيمة كخط أساس ونعلن إن الثقة منخفضة */
  if (clean.length === 1) {
    const base = Math.max(0, values[0] ?? 0);
    let month = clean[0].month;
    const points: ForecastPoint[] = [];
    for (let i = 1; i <= horizon; i++) {
      month = nextMonth(month);
      const band = Math.max(base * 0.2, 1);
      points.push({
        month,
        value: Math.round(base),
        low: Math.max(0, Math.round(base - band)),
        high: Math.round(base + band),
      });
    }
    return {
      method: "moving_average",
      methodLabel: METHOD_LABEL.moving_average,
      history: clean,
      points,
      slope: 0,
      r2: 0,
      growthPct: 0,
      confidence: 38,
      notes: ["التوقع مبني على شهر واحد فقط — بيتثبت على آخر رقم معروف لحد ما تتراكم أشهر أكتر."],
    };
  }

  const { slope, intercept, r2 } = linreg(values);
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const residuals = values.map((y, x) => y - (intercept + slope * x));
  const rmse = Math.sqrt(residuals.reduce((a, b) => a + b * b, 0) / values.length);

  let method: ForecastMethod = "linear";
  if (clean.length >= 13) {
    method = "seasonal_naive";
    notes.push("تم اكتشاف تاريخ يزيد عن سنة — أُخذت الموسمية في الحساب.");
  } else if (r2 < 0.25) {
    method = "moving_average";
    notes.push(`الاتجاه غير واضح (R² = ${(r2 * 100).toFixed(0)}%) — استُخدم المتوسط المتحرك بدل الاتجاه.`);
  }

  const last3 = values.slice(-3);
  const ma = last3.reduce((a, b) => a + b, 0) / last3.length;

  const points: ForecastPoint[] = [];
  let month = clean[clean.length - 1].month;
  for (let i = 1; i <= horizon; i++) {
    month = nextMonth(month);
    let value: number;
    if (method === "linear") {
      value = intercept + slope * (values.length - 1 + i);
    } else if (method === "moving_average") {
      value = ma;
    } else {
      const sameMonthLastYear = clean[clean.length - 12 + i - 1]?.value ?? ma;
      const yoyTrend = mean > 0 ? 1 + (slope * 12) / Math.max(1, mean) : 1;
      value = sameMonthLastYear * Math.max(0.4, Math.min(2.2, yoyTrend));
    }
    value = Math.max(0, value);
    const band = Math.max(rmse, Math.abs(value) * 0.08);
    points.push({
      month,
      value: Math.round(value),
      low: Math.max(0, Math.round(value - band)),
      high: Math.round(value + band),
    });
  }

  const growthPct = mean > 0 ? (slope / mean) * 100 : 0;
  const spread = mean > 0 ? rmse / mean : 1;
  const confidence = Math.round(
    Math.max(
      20,
      Math.min(92, 40 + Math.min(24, clean.length * 2) + r2 * 30 - Math.min(30, spread * 45))
    )
  );

  if (clean.length < 4) notes.push("عدد الأشهر قليل — الثقة منخفضة والتوقع يتحسّن مع تراكم البيانات.");
  if (spread > 0.45) notes.push("تباين المبيعات بين الأشهر مرتفع — الفاصل المتوقع واسع.");

  return {
    method,
    methodLabel: METHOD_LABEL[method],
    history: clean,
    points,
    slope,
    r2,
    growthPct,
    confidence,
    notes,
  };
}

export type ProfitProjection = {
  months: Array<{
    month: string;
    sales: number;
    purchases: number;
    profit: number;
    marginPct: number;
  }>;
  salesForecast: ForecastResult;
  profitForecast: ForecastResult;
  breakevenNote: string;
};

/** توقع الأرباح والخسائر من سلسلة المبيعات والمشتريات وهامش الربح الفعلي */
export function projectProfit(params: {
  monthlySales: MoneyPoint[];
  monthlyPurchases: MoneyPoint[];
  monthlyProfit: MoneyPoint[];
  horizon?: number;
}): ProfitProjection {
  const horizon = params.horizon ?? 3;
  const salesForecast = forecastSeries(params.monthlySales, horizon);
  const profitForecast = forecastSeries(params.monthlyProfit, horizon);
  const purchasesForecast = forecastSeries(params.monthlyPurchases, horizon);

  const months = salesForecast.points.map((p, i) => {
    const sales = p.value;
    const purchases = purchasesForecast.points[i]?.value ?? 0;
    const profit = profitForecast.points[i]?.value ?? sales - purchases;
    return {
      month: p.month,
      sales,
      purchases,
      profit,
      marginPct: sales > 0 ? (profit / sales) * 100 : 0,
    };
  });

  const negative = months.filter((m) => m.profit <= 0);
  const breakevenNote = negative.length
    ? `تحذير: ${negative.length} شهر متوقع بخسارة أو بدون ربح — أولها ${monthLabelAr(negative[0].month)}.`
    : months.length
      ? `كل الأشهر المتوقعة رابحة، بمتوسط هامش ${(
          months.reduce((a, m) => a + m.marginPct, 0) / months.length
        ).toFixed(1)}%.`
      : "لا توجد بيانات كافية لتوقع الربحية.";

  return { months, salesForecast, profitForecast, breakevenNote };
}

/** اكتشاف الشهور الشاذة (ارتفاع/انخفاض غير معتاد) */
export function detectAnomalies(history: MoneyPoint[]): Array<{
  month: string;
  value: number;
  deviationPct: number;
  kind: "spike" | "drop";
}> {
  if (history.length < 4) return [];
  const values = history.map((p) => p.value);
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const sd = Math.sqrt(values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length);
  if (sd <= 0) return [];
  return history
    .map((p) => ({
      month: p.month,
      value: p.value,
      deviationPct: mean > 0 ? ((p.value - mean) / mean) * 100 : 0,
      z: (p.value - mean) / sd,
    }))
    .filter((p) => Math.abs(p.z) >= 1.6)
    .map(({ month, value, deviationPct, z }) => ({
      month,
      value,
      deviationPct,
      kind: z > 0 ? ("spike" as const) : ("drop" as const),
    }));
}
