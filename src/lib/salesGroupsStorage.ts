import { isSeedDataDisabled, markSystemDataActive } from "@/lib/systemDataBackup";
import type { CatalogProduct } from "@/lib/productCatalogStorage";
import { readBusinessRaw, writeBusinessRaw } from "@/lib/erpStore";

const KEY = "erp_sales_groups_v2";
const LEGACY_KEY = "erp_sales_groups_v1";

/** مجموعة بيعية مفتوحة — طريقة بيع/تسعير يضيفها المستخدم بحرية */
export type SalesGroup = {
  id: string;
  name: string;
  active: boolean;
  sortOrder: number;
  /**
   * توافق قديم فقط — استخدم getProductTierPrice / setProductTierPrice
   * @deprecated
   */
  priceField?:
    | "priceWholesale"
    | "priceHalfWholesale"
    | "priceQuarterWholesale"
    | "priceRetail"
    | "priceWorkshops"
    | string;
};

const DEFAULT_GROUPS: SalesGroup[] = [
  { id: "sg-wholesale", name: "جملة", active: true, sortOrder: 1, priceField: "priceWholesale" },
  { id: "sg-half", name: "نص جملة", active: true, sortOrder: 2, priceField: "priceHalfWholesale" },
  { id: "sg-quarter", name: "ربع جملة", active: true, sortOrder: 3, priceField: "priceQuarterWholesale" },
  { id: "sg-workshops", name: "عملاء الورش", active: true, sortOrder: 4, priceField: "priceWorkshops" },
  { id: "sg-retail", name: "قطاعي", active: true, sortOrder: 5, priceField: "priceRetail" },
];

/** أسماء بديلة للمجموعات القديمة → الاسم الحالي */
const GROUP_NAME_ALIASES: Record<string, string[]> = {
  "نص جملة": ["نصف جملة", "نص جمله"],
  "ربع جملة": ["جملة الجملة", "ربع جمله"],
  "عملاء الورش": ["ورش"],
};

function groupNameMatches(groupName: string, ...candidates: string[]): boolean {
  const n = groupName.trim();
  for (const c of candidates) {
    if (n === c) return true;
    const aliases = GROUP_NAME_ALIASES[c];
    if (aliases?.includes(n)) return true;
  }
  return false;
}

function normalizeGroup(g: Partial<SalesGroup>, index = 0): SalesGroup {
  return {
    id: g.id || nextSalesGroupId([]),
    name: (g.name || "").trim() || `طريقة ${index + 1}`,
    active: g.active !== false,
    sortOrder: typeof g.sortOrder === "number" ? g.sortOrder : index + 1,
    priceField: g.priceField,
  };
}

export function loadSalesGroups(): SalesGroup[] {
  try {
    const raw = readBusinessRaw(KEY) || readBusinessRaw(LEGACY_KEY);
    if (!raw) return isSeedDataDisabled() ? [] : DEFAULT_GROUPS.map(normalizeGroup);
    const p = JSON.parse(raw) as Partial<SalesGroup>[];
    if (!Array.isArray(p) || !p.length) {
      return isSeedDataDisabled() ? [] : DEFAULT_GROUPS.map(normalizeGroup);
    }
    const rows = p.map((g, i) => normalizeGroup(g, i)).sort((a, b) => a.sortOrder - b.sortOrder);
    const seen = new Set<string>();
    const unique: SalesGroup[] = [];
    let collapsed = false;
    for (const g of rows) {
      const key = foldSaleName(canonicalSaleTypeName(g.name));
      if (seen.has(key)) {
        collapsed = true;
        continue;
      }
      seen.add(key);
      const canon = canonicalSaleTypeName(g.name);
      if (canon !== g.name) {
        unique.push({ ...g, name: canon });
        collapsed = true;
      } else {
        unique.push(g);
      }
    }
    if (!readBusinessRaw(KEY) || collapsed) saveSalesGroups(unique);
    return unique;
  } catch {
    return isSeedDataDisabled() ? [] : DEFAULT_GROUPS.map(normalizeGroup);
  }
}

export function saveSalesGroups(rows: SalesGroup[]) {
  if (rows.length > 0) markSystemDataActive();
  void writeBusinessRaw(KEY, JSON.stringify(rows.map((g, i) => normalizeGroup(g, i))));
}

export function activeSalesGroups(): SalesGroup[] {
  return loadSalesGroups().filter((g) => g.active);
}

function foldSaleName(name: string): string {
  return name
    .trim()
    .replace(/[\u064B-\u0652\u0670\u0640]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/\s+/g, " ");
}

const FOLDED_ALIAS_TO_CANON: Record<string, string> = {
  "نصف جمله": "نص جملة",
  "نص جمله": "نص جملة",
  "نصف جملة": "نص جملة",
  "ربع جمله": "ربع جملة",
  "جمله الجمله": "ربع جملة",
  "جملة الجمله": "ربع جملة",
  "جمله الجملة": "ربع جملة",
  "جملة الجملة": "ربع جملة",
  "ورش": "عملاء الورش",
  "ورش جمله": "عملاء الورش",
  "جمله": "جملة",
};

export function canonicalSaleTypeName(name: string): string {
  const folded = foldSaleName(name);
  return FOLDED_ALIAS_TO_CANON[folded] || name.trim();
}

export function resolveSaleTypeValue(current: string, options: string[]): string {
  if (options.includes(current)) return current;
  const canon = canonicalSaleTypeName(current);
  if (options.includes(canon)) return canon;
  return options[0] || current || "";
}

export function uniqueSaleTypeNames(names: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of names) {
    const canon = canonicalSaleTypeName(raw);
    if (!canon) continue;
    const key = foldSaleName(canon);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(canon);
  }
  return out;
}

export function activeSalesGroupNames(): string[] {
  return uniqueSaleTypeNames(activeSalesGroups().map((g) => g.name));
}

export function salesGroupByName(name: string): SalesGroup | undefined {
  return loadSalesGroups().find((g) => g.name === name && g.active);
}

export function salesGroupById(id: string): SalesGroup | undefined {
  return loadSalesGroups().find((g) => g.id === id);
}

export function nextSalesGroupId(_rows: SalesGroup[]): string {
  return `sg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
}

/** قراءة سعر البيع للمنتج لمجموعة بيعية (tierPrices ثم الحقول القديمة) */
export function getProductTierPrice(p: CatalogProduct, group: SalesGroup): number {
  const fromTier = p.tierPrices?.[group.id];
  if (typeof fromTier === "number" && fromTier > 0) return fromTier;
  const fromName = p.tierPrices?.[group.name];
  if (typeof fromName === "number" && fromName > 0) return fromName;

  const legacy = group.priceField;
  if (legacy && legacy in p) {
    const v = (p as Record<string, unknown>)[legacy];
    if (typeof v === "number" && v > 0) return v;
  }

  // توافق أسماء افتراضية (والأسماء القديمة)
  if (groupNameMatches(group.name, "جملة")) return p.priceWholesale ?? 0;
  if (groupNameMatches(group.name, "نص جملة", "نصف جملة"))
    return p.priceHalfWholesale ?? p.priceWholesale ?? 0;
  if (groupNameMatches(group.name, "ربع جملة", "جملة الجملة"))
    return p.priceQuarterWholesale ?? p.priceWholesale ?? 0;
  if (groupNameMatches(group.name, "قطاعي")) return p.priceRetail ?? 0;
  if (groupNameMatches(group.name, "عملاء الورش", "ورش")) return p.priceWorkshops ?? 0;
  return 0;
}

/** قراءة سعر الشراء للمنتج لمجموعة بيعية */
export function getProductTierPurchasePrice(p: CatalogProduct, group: SalesGroup): number {
  const fromTier = p.tierPurchasePrices?.[group.id];
  if (typeof fromTier === "number" && fromTier > 0) return fromTier;
  const fromName = p.tierPurchasePrices?.[group.name];
  if (typeof fromName === "number" && fromName > 0) return fromName;
  return 0;
}

/** كتابة سعر بيع منتج لمجموعة بيعية */
export function withProductTierPrice(
  p: CatalogProduct,
  group: SalesGroup,
  amount: number | undefined
): CatalogProduct {
  const tierPrices = { ...(p.tierPrices || {}) };
  if (amount === undefined || !Number.isFinite(amount)) {
    delete tierPrices[group.id];
  } else {
    tierPrices[group.id] = amount;
  }

  const next: CatalogProduct = { ...p, tierPrices };

  // حافظ على الحقول القديمة للمجموعات الافتراضية
  const legacy = group.priceField;
  if (legacy === "priceWholesale" || groupNameMatches(group.name, "جملة")) next.priceWholesale = amount;
  if (legacy === "priceHalfWholesale" || groupNameMatches(group.name, "نص جملة", "نصف جملة"))
    next.priceHalfWholesale = amount;
  if (legacy === "priceQuarterWholesale" || groupNameMatches(group.name, "ربع جملة", "جملة الجملة"))
    next.priceQuarterWholesale = amount;
  if (legacy === "priceRetail" || groupNameMatches(group.name, "قطاعي")) next.priceRetail = amount;
  if (legacy === "priceWorkshops" || groupNameMatches(group.name, "عملاء الورش", "ورش"))
    next.priceWorkshops = amount;

  return next;
}

/** كتابة سعر شراء منتج لمجموعة بيعية */
export function withProductTierPurchasePrice(
  p: CatalogProduct,
  group: SalesGroup,
  amount: number | undefined
): CatalogProduct {
  const tierPurchasePrices = { ...(p.tierPurchasePrices || {}) };
  if (amount === undefined || !Number.isFinite(amount)) {
    delete tierPurchasePrices[group.id];
  } else {
    tierPurchasePrices[group.id] = amount;
  }
  return { ...p, tierPurchasePrices };
}

/** يرفض إن كان سعر البيع أقل من سعر الشراء لنفس المجموعة */
export function validateTierSaleVsPurchase(
  p: CatalogProduct,
  group: SalesGroup,
  saleAmount?: number
): { ok: true } | { ok: false; purchase: number; sale: number; message: string } {
  const purchase = getProductTierPurchasePrice(p, group);
  const sale =
    saleAmount !== undefined && Number.isFinite(saleAmount)
      ? saleAmount
      : getProductTierPrice(p, group);
  if (purchase > 0 && sale > 0 && sale + 0.001 < purchase) {
    return {
      ok: false,
      purchase,
      sale,
      message: `السعر أقل من سعر الشراء اللي هو ${purchase.toLocaleString("ar-EG")} ج.م (مجموعة «${group.name}»)`,
    };
  }
  return { ok: true };
}

/** التحقق من كل مجموعات المنتج */
export function validateAllTierPrices(p: CatalogProduct, groups: SalesGroup[]) {
  for (const g of groups) {
    const r = validateTierSaleVsPurchase(p, g);
    if (!r.ok) return r;
  }
  return { ok: true as const };
}

/** يضمن وجود المجموعات الافتراضية (جملة / نص جملة / ربع جملة / ورش / قطاعي) */
export function ensureDefaultSalesGroups(): SalesGroup[] {
  const rows = loadSalesGroups();
  const byId = new Map(rows.map((g) => [g.id, g]));
  let changed = false;
  for (const def of DEFAULT_GROUPS) {
    const existing = byId.get(def.id);
    if (!existing) {
      rows.push(normalizeGroup(def, rows.length));
      changed = true;
      continue;
    }
    // تحديث الأسماء القديمة للمعرّفات الافتراضية فقط
    if (existing.name !== def.name && existing.id === def.id) {
      const idx = rows.findIndex((g) => g.id === def.id);
      if (idx >= 0) {
        rows[idx] = { ...rows[idx], name: def.name, priceField: def.priceField };
        changed = true;
      }
    }
  }
  if (changed) saveSalesGroups(rows);
  return loadSalesGroups();
}
