import { isSeedDataDisabled, markSystemDataActive } from "@/lib/systemDataBackup";
import { loadAccountingGovernance, saveAccountingGovernance } from "@/lib/accountingGovernance";
import { readBusinessRaw, writeBusinessRaw } from "@/lib/erpStore";

export const CURRENCY_RATES_KEY = "erp_currency_rates_v1";

export type CurrencyRate = {
  code: string;
  name: string;
  nameEn: string;
  symbol: string;
  buyRate: number;
  sellRate: number;
  /** سعر التحويل الأساسي إلى الجنيه المصري */
  centralRate: number;
  lastUpdate: string;
  change: number;
};

export type RateKind = "central" | "buy" | "sell";

export const DEFAULT_CURRENCY_RATES: CurrencyRate[] = [
  { code: "USD", name: "دولار أمريكي", nameEn: "US Dollar", symbol: "$", buyRate: 50.2, sellRate: 50.8, centralRate: 50.5, lastUpdate: "2026-04-13", change: 0.3 },
  { code: "EUR", name: "يورو", nameEn: "Euro", symbol: "€", buyRate: 54.8, sellRate: 55.6, centralRate: 55.2, lastUpdate: "2026-04-13", change: -0.15 },
  { code: "GBP", name: "جنيه استرليني", nameEn: "British Pound", symbol: "£", buyRate: 63.5, sellRate: 64.3, centralRate: 63.9, lastUpdate: "2026-04-13", change: 0.45 },
  { code: "CNY", name: "يوان صيني", nameEn: "Chinese Yuan", symbol: "¥", buyRate: 6.9, sellRate: 7.2, centralRate: 7.05, lastUpdate: "2026-04-13", change: -0.05 },
  { code: "SAR", name: "ريال سعودي", nameEn: "Saudi Riyal", symbol: "﷼", buyRate: 13.35, sellRate: 13.55, centralRate: 13.45, lastUpdate: "2026-04-13", change: 0.02 },
  { code: "AED", name: "درهم إماراتي", nameEn: "UAE Dirham", symbol: "د.إ", buyRate: 13.65, sellRate: 13.85, centralRate: 13.75, lastUpdate: "2026-04-13", change: 0.01 },
];

function normalize(row: Partial<CurrencyRate>): CurrencyRate | null {
  const code = String(row.code || "")
    .trim()
    .toUpperCase();
  if (!code || code === "EGP") return null;
  const buy = Number(row.buyRate) || 0;
  const sell = Number(row.sellRate) || buy;
  const central = Number(row.centralRate) || (buy && sell ? (buy + sell) / 2 : buy || sell);
  if (central <= 0) return null;
  return {
    code,
    name: (row.name || code).trim(),
    nameEn: (row.nameEn || row.name || code).trim(),
    symbol: (row.symbol || code).trim(),
    buyRate: buy || central,
    sellRate: sell || central,
    centralRate: central,
    lastUpdate: row.lastUpdate || new Date().toISOString().split("T")[0],
    change: Number(row.change) || 0,
  };
}

export function loadCurrencyRates(): CurrencyRate[] {
  try {
    const raw = readBusinessRaw(CURRENCY_RATES_KEY);
    if (!raw) return isSeedDataDisabled() ? [] : [...DEFAULT_CURRENCY_RATES];
    const parsed = JSON.parse(raw) as Partial<CurrencyRate>[];
    if (!Array.isArray(parsed) || !parsed.length) {
      return isSeedDataDisabled() ? [] : [...DEFAULT_CURRENCY_RATES];
    }
    return parsed.map(normalize).filter(Boolean) as CurrencyRate[];
  } catch {
    return isSeedDataDisabled() ? [] : [...DEFAULT_CURRENCY_RATES];
  }
}

export function saveCurrencyRates(rows: CurrencyRate[]) {
  const clean = rows.map(normalize).filter(Boolean) as CurrencyRate[];
  if (clean.length > 0) markSystemDataActive();
  void writeBusinessRaw(CURRENCY_RATES_KEY, JSON.stringify(clean));
  syncCurrencyRatesToAccounting(clean);
}

/** يزامن أسعار الصرف مع إعدادات الحوكمة المحاسبية */
export function syncCurrencyRatesToAccounting(rows: CurrencyRate[] = loadCurrencyRates()) {
  try {
    const settings = loadAccountingGovernance();
    const currencyRates: Record<string, number> = { EGP: 1 };
    for (const r of rows) currencyRates[r.code] = r.centralRate;
    const enabled = Array.from(new Set(["EGP", ...rows.map((r) => r.code)]));
    saveAccountingGovernance({
      ...settings,
      currencyRates,
      enabledCurrencies: enabled,
    });
  } catch {
    /* تجاهل لو الحوكمة غير جاهزة */
  }
}

export function findCurrency(code: string): CurrencyRate | undefined {
  const c = code.trim().toUpperCase();
  if (c === "EGP") return undefined;
  return loadCurrencyRates().find((r) => r.code === c);
}

/** سعر التحويل للعملة مقابل الجنيه — 1 للعملة المحلية */
export function getExchangeRate(currency: string, kind: RateKind = "central"): number {
  const c = (currency || "EGP").trim().toUpperCase();
  if (!c || c === "EGP") return 1;
  const row = findCurrency(c);
  if (!row) {
    // توافق مع إعدادات الحوكمة إن كانت العملة هناك فقط
    try {
      const fromGov = loadAccountingGovernance().currencyRates[c];
      if (fromGov && fromGov > 0) return fromGov;
    } catch {
      /* */
    }
    return 1;
  }
  if (kind === "buy") return row.buyRate || row.centralRate;
  if (kind === "sell") return row.sellRate || row.centralRate;
  return row.centralRate || row.buyRate || 1;
}

/** تحويل مبلغ بعملة أجنبية إلى جنيه مصري */
export function toEGP(amountForeign: number, currency: string, kind: RateKind = "central"): number {
  const n = Number(amountForeign) || 0;
  if (!n) return 0;
  return Math.round(n * getExchangeRate(currency, kind));
}

/** تحويل جنيه إلى عملة أجنبية */
export function fromEGP(amountEGP: number, currency: string, kind: RateKind = "central"): number {
  const rate = getExchangeRate(currency, kind);
  if (!rate) return 0;
  return (Number(amountEGP) || 0) / rate;
}

export function roundForeign(amount: number, digits = 4): number {
  const f = 10 ** digits;
  return Math.round((Number(amount) || 0) * f) / f;
}

/** أسعار الكتالوج بالجنيه — نحوّلها لعملة الفاتورة بدل ما نلصق الرقم كدولار */
export function egpToInvoiceAmount(amountEgp: number, invoiceCurrency: string): number {
  const n = Number(amountEgp) || 0;
  if (!n) return 0;
  const c = (invoiceCurrency || "EGP").trim().toUpperCase();
  if (!c || c === "EGP") return n;
  return roundForeign(fromEGP(n, c, "central"));
}

/** مبلغ فاتورة بعملتها → جنيه للكتالوج وحساب المورد */
export function invoiceAmountToEgp(amount: number, invoiceCurrency: string): number {
  return toEGP(amount, invoiceCurrency, "central");
}

export function currencySelectOptions(includeEgp = true): { value: string; label: string }[] {
  const opts = loadCurrencyRates().map((r) => ({
    value: r.code,
    label: `${r.name} (${r.code}) · ${r.centralRate.toFixed(2)} ج.م`,
  }));
  if (includeEgp) {
    return [{ value: "EGP", label: "جنيه مصري (EGP) · 1" }, ...opts];
  }
  return opts;
}

export function formatFxHint(currency: string, foreignAmount: number): string {
  const c = (currency || "EGP").toUpperCase();
  if (c === "EGP") return `${Math.round(foreignAmount).toLocaleString("ar-EG")} ج.م`;
  const rate = getExchangeRate(c);
  const egp = toEGP(foreignAmount, c);
  return `${foreignAmount.toLocaleString("en-US")} ${c} × ${rate.toFixed(2)} = ${egp.toLocaleString("ar-EG")} ج.م`;
}
