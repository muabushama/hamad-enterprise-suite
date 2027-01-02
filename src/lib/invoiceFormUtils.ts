import type { StoredInvoiceItem } from "@/lib/salesInvoicesStorage";
import type { InvoiceLine } from "@/hooks/useInvoiceSuggestions";
import {
  loadCatalog,
  resolveSaleUnits,
  catalogUnitCost,
} from "@/lib/productCatalogStorage";

export function lineId() {
  return typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : `L-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export function formatMoney(n: number) {
  return Math.round(n).toLocaleString("en-US");
}

export function parseAmount(s: string | number | undefined | null) {
  if (typeof s === "number") return Number.isFinite(s) ? s : 0;
  const normalized = String(s ?? "")
    .trim()
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace(/[٬،]/g, "")
    .replace(/,/g, "")
    .replace(/[^\d.-]/g, "");
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function localIsoDate(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** وحدات المنتج فقط — بدون القائمة العامة دستة/كرتونة. تُبقي وحدة السطر الحالية إن وُجدت. */
export function unitChoicesForProduct(draft: {
  unit?: string;
  unitPiece?: string;
  availableUnits?: string[];
  saleUnits?: { unitName?: string }[];
} | null | undefined): string[] {
  const names: string[] = [];
  const add = (value?: string) => {
    const name = String(value || "").trim();
    if (name && !names.includes(name)) names.push(name);
  };
  for (const unit of draft?.availableUnits || []) add(unit);
  for (const unit of draft?.saleUnits || []) add(unit?.unitName);
  add(draft?.unit);
  add(draft?.unitPiece);
  if (!names.length) add("قطعة");
  return names;
}

export function linesToStored(lines: InvoiceLine[]): StoredInvoiceItem[] {
  return lines.map((l) => {
    const disc = Math.max(0, Number(l.discount) || 0);
    const t = Math.max(0, l.qty * l.price - disc);
    return {
      sku: l.sku || undefined,
      productId: l.productId,
      name: l.name,
      category: l.category || undefined,
      serial: l.serial || undefined,
      qty: l.qty,
      unit: l.unit,
      price: formatMoney(l.price),
      total: formatMoney(t),
      selectedSalePriceId: l.selectedSalePriceId,
      salePriceLabel: l.salePriceLabel,
      selectedPurchasePriceId: l.selectedPurchasePriceId,
      purchasePriceLabel: l.purchasePriceLabel,
      costPrice: l.costPrice ?? l.costPerPiece,
      note: l.note || undefined,
      discount: disc || undefined,
      discountPct: l.discountPct || undefined,
      branch: l.branch || undefined,
      warehouse: l.warehouse || undefined,
      supplierCode: l.supplierCode || undefined,
      side: l.side,
      sideKind: l.sideKind,
      colorId: l.colorId,
      colorName: l.colorName,
    };
  });
}

export function storedToLines(stored?: StoredInvoiceItem[]): InvoiceLine[] {
  if (!stored?.length) return [];
  const catalog = loadCatalog([]);
  return stored.map((it) => {
    const cat = catalog.find(
      (p) =>
        (it.sku && (p.sku === it.sku || p.warehouseSku === it.sku || p.id === it.sku)) ||
        p.nameAr === it.name
    );
    const units = cat ? resolveSaleUnits(cat).map((u) => u.unitName) : undefined;
    const saleOpts = cat?.multiSalePrices ? cat.salePrices : undefined;
    const buyOpts = cat?.multiPurchasePrices ? cat.purchasePrices : undefined;
    return {
      id: lineId(),
      sku: it.sku ?? "",
      productId: cat?.id,
      name: it.name,
      category: it.category ?? "",
      serial: it.serial ?? "",
      qty: it.qty,
      unit: it.unit,
      availableUnits: units?.length
        ? units
        : ([it.unit, "قطعة", "دستة", "نص دستة", "أروسة"].filter(Boolean) as string[]),
      costPerPiece: it.costPrice ?? (cat ? catalogUnitCost(cat) : 0),
      price: parseAmount(it.price),
      basePrice: parseAmount(it.price),
      salePriceOptions: saleOpts,
      purchasePriceOptions: buyOpts,
      selectedSalePriceId: it.selectedSalePriceId,
      selectedPurchasePriceId: it.selectedPurchasePriceId,
      salePriceLabel: it.salePriceLabel,
      purchasePriceLabel: it.purchasePriceLabel,
      costPrice: it.costPrice,
      note: it.note || "",
      discount: Number(it.discount) || 0,
      discountPct: Number(it.discountPct) || 0,
      branch: it.branch || "",
      warehouse: it.warehouse || "",
      supplierCode: it.supplierCode || "",
      side: it.side,
      sideKind: it.sideKind,
      colorId: it.colorId,
      colorName: it.colorName,
      colorOptions: cat?.multiColor
        ? (cat.colorVariants || []).filter((c) => c.name?.trim()).map((c) => ({ id: c.id, name: c.name }))
        : undefined,
    };
  });
}
