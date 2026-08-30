const KEY = "erp_sales_settings_v1";

export type SalesSettings = {
  vatPct: number;
  maxDiscountPct: number;
};

const DEFAULT: SalesSettings = {
  vatPct: 0,
  maxDiscountPct: 5,
};

export function loadSalesSettings(): SalesSettings {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULT };
    const p = JSON.parse(raw) as SalesSettings;
    return {
      // الضريبة ملغاة من النظام — دائماً صفر
      vatPct: 0,
      maxDiscountPct: Number(p.maxDiscountPct) || DEFAULT.maxDiscountPct,
    };
  } catch {
    return { ...DEFAULT };
  }
}

export function saveSalesSettings(s: SalesSettings) {
  localStorage.setItem(KEY, JSON.stringify({ ...s, vatPct: 0 }));
}
