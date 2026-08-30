import type { CatalogProduct, NamedPrice } from "@/lib/productCatalogStorage";
import {
  getDefaultNamedPrice,
  getDefaultSaleAmount,
  normalizeNamedPrices,
} from "@/lib/productCatalogStorage";
import type { InventoryItem } from "@/lib/inventoryStorage";
import { loadSalesSettings } from "@/lib/salesSettingsStorage";
import {
  loadSalesGroups,
  salesGroupByName,
  getProductTierPrice,
  getProductTierPurchasePrice,
  activeSalesGroups,
} from "@/lib/salesGroupsStorage";

/** سعر الشراء للمجموعة البيعية المختارة (إن وُجد) وإلا تكلفة الوحدة العامة */
export function catalogPurchaseForSaleType(p: CatalogProduct, saleType: string): number {
  const group = salesGroupByName(saleType) || loadSalesGroups().find((g) => g.name === saleType);
  if (group) {
    const v = getProductTierPurchasePrice(p, group);
    if (v > 0) return v;
  }
  return Number(p.defaultPurchasePrice || p.lastPurchasePrice || p.openingUnitCost || 0) || 0;
}

export function catalogPriceForSaleType(p: CatalogProduct, saleType: string): number {
  // قائمة أسعار البيع المسماة: تطابق التسمية مع نوع البيع أولاً
  if (p.multiSalePrices && p.salePrices?.length) {
    const rows = normalizeNamedPrices(p.salePrices);
    const byLabel = rows.find(
      (r) => r.label.trim() === (saleType || "").trim() && r.amount > 0
    );
    if (byLabel) return byLabel.amount;
    const def = getDefaultNamedPrice(rows);
    if (def && def.amount > 0) return def.amount;
  }
  const group = salesGroupByName(saleType) || loadSalesGroups().find((g) => g.name === saleType);
  if (group) {
    const v = getProductTierPrice(p, group);
    if (v > 0) return v;
  }
  switch (saleType) {
    case "جملة":
      return p.priceWholesale || p.defaultSalePrice || 0;
    case "نصف جملة":
      return p.priceHalfWholesale || p.priceWholesale || p.defaultSalePrice || 0;
    case "جملة الجملة":
      return p.priceQuarterWholesale || p.priceWholesale || p.defaultSalePrice || 0;
    case "قطاعي":
      return p.priceRetail || p.defaultSalePrice || 0;
    case "ورش":
      return p.priceWorkshops || p.defaultSalePrice || 0;
    default:
      return getDefaultSaleAmount(p) || p.defaultSalePrice || p.priceRetail || p.priceWholesale || 0;
  }
}

/** السعر الأساسي المسجّل عند إضافة المنتج */
export function catalogBasePrice(p: CatalogProduct): number {
  return (
    getDefaultSaleAmount(p) ||
    p.defaultSalePrice ||
    p.priceRetail ||
    p.priceWholesale ||
    0
  );
}

export function resolveSalePriceById(p: CatalogProduct, priceId?: string): NamedPrice | undefined {
  if (!p.salePrices?.length) return undefined;
  const rows = normalizeNamedPrices(p.salePrices);
  if (priceId) {
    const hit = rows.find((r) => r.id === priceId);
    if (hit) return hit;
  }
  return getDefaultNamedPrice(rows);
}

export function resolvePurchasePriceById(p: CatalogProduct, priceId?: string): NamedPrice | undefined {
  if (!p.purchasePrices?.length) return undefined;
  const rows = normalizeNamedPrices(p.purchasePrices);
  if (priceId) {
    const hit = rows.find((r) => r.id === priceId);
    if (hit) return hit;
  }
  return getDefaultNamedPrice(rows);
}

export function inventorySalePrice(item: InventoryItem): number {
  return Number(item.salePrice) || 0;
}

/**
 * حساب إجمالي الفاتورة.
 * يمكن تمرير خصم كنسبة و/أو كمبلغ — يُؤخذ الأكبر بينهما ضمن حد النسبة الأقصى،
 * أو يُستخدم المبلغ مباشرة إن مُرّر صراحةً.
 */
export function calcInvoiceTotals(
  subtotal: number,
  discountPctOverride?: number,
  discountAmountOverride?: number
) {
  const { vatPct, maxDiscountPct } = loadSalesSettings();
  const hasAmount =
    discountAmountOverride !== undefined &&
    Number.isFinite(discountAmountOverride) &&
    Number(discountAmountOverride) >= 0;
  const hasPct =
    discountPctOverride !== undefined && Number.isFinite(discountPctOverride);

  let discountPct = 0;
  let discount = 0;

  if (hasAmount && hasPct) {
    // المبلغ هو المصدر؛ النسبة للعرض
    discount = Math.min(Math.round(Number(discountAmountOverride)), Math.round(subtotal));
    discountPct = subtotal > 0 ? Math.round((discount / subtotal) * 1000) / 10 : 0;
    const maxByPct = Math.round(subtotal * (maxDiscountPct / 100));
    if (discount > maxByPct) {
      discount = maxByPct;
      discountPct = maxDiscountPct;
    }
  } else if (hasAmount) {
    discount = Math.min(Math.round(Number(discountAmountOverride)), Math.round(subtotal));
    const maxByPct = Math.round(subtotal * (maxDiscountPct / 100));
    if (discount > maxByPct) discount = maxByPct;
    discountPct = subtotal > 0 ? Math.round((discount / subtotal) * 1000) / 10 : 0;
  } else {
    const pctRaw = hasPct ? Number(discountPctOverride) : maxDiscountPct;
    discountPct = Math.min(Math.max(0, pctRaw), maxDiscountPct);
    discount = Math.round(subtotal * (discountPct / 100));
  }

  const afterDiscount = Math.max(0, subtotal - discount);
  // النظام بدون ضريبة قيمة مضافة — الضريبة دائماً صفر
  const tax = 0;
  const total = afterDiscount;
  return { discount, tax, total, vatPct: 0, maxDiscountPct, discountPct };
}

export function saleTypeOptions(): { value: string; label: string }[] {
  return activeSalesGroups().map((g) => ({ value: g.name, label: g.name }));
}
